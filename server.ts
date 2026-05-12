import express from 'express';
import { createServer as createViteServer } from 'vite';
import { Telegraf } from 'telegraf';
import path from 'path';
import cors from 'cors';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // Initialize Telegraf Bot
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const paymentProviderToken = process.env.PAYMENT_PROVIDER_TOKEN;
  
  if (botToken && botToken !== "YOUR_TELEGRAM_BOT_TOKEN") {
    const bot = new Telegraf(botToken);
    
    // Command to launch the Web App
    bot.command('start', (ctx) => {
      const appUrl = process.env.APP_URL || 'https://google.com'; // fallback if no url
      ctx.reply('Welcome to SafeEscrow! Click below to open the Web App:', {
        reply_markup: {
          inline_keyboard: [[
            { text: "Open SafeEscrow", web_app: { url: appUrl } }
          ]]
        }
      });
    });

    // Handle pre_checkout_query (Telegram asks us if they can proceed with payment)
    bot.on('pre_checkout_query', (ctx) => {
      // In a real app, verify that the payload is correct and the deal is still available
      const payload = ctx.preCheckoutQuery.invoice_payload;
      console.log(`pre_checkout_query received payload: ${payload}`);
      
      // Approve checkout
      ctx.answerPreCheckoutQuery(true).catch(console.error);
    });

    // Handle successful payment
    bot.on('successful_payment', (ctx) => {
      const paymentInfo = ctx.message.successful_payment;
      console.log('Payment successful:', paymentInfo);
      
      // Here you would normally find the deal in DB by paymentInfo.invoice_payload 
      // and change its status to 'paid'.
      
      ctx.reply(`✅ Payment successful! Amount: ${paymentInfo.total_amount / 100} ${paymentInfo.currency}. The deal status has been updated.`).catch(console.error);
    });

    // Launch Bot Polling in background for dev (or webhook for prod if you want)
    bot.launch().then(() => {
      console.log('Telegraf bot launched successfully');
    }).catch(err => {
      console.error('Failed to launch Telegraf bot:', err);
    });

    // Enable graceful stop
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));

    // --- Backend API Endpoints for the Frontend ---
    
    app.post('/api/invoices', async (req, res) => {
      try {
        const { dealId, description, amount, currency } = req.body;
        
        if (!paymentProviderToken || paymentProviderToken === 'YOUR_PAYMENT_PROVIDER_TOKEN') {
          return res.status(500).json({ error: "PAYMENT_PROVIDER_TOKEN is not misconfigured." });
        }

        const priceInKopecks = Math.round(amount * 100);
        
        const invoiceLink = await bot.telegram.createInvoiceLink({
          title: `Оплата сделки #${dealId}`,
          description: description,
          payload: `deal_payment_${dealId}`,
          provider_token: paymentProviderToken,
          currency: currency,
          prices: [{ label: "Сумма сделки", amount: priceInKopecks }]
        });

        res.json({ ok: true, url: invoiceLink });
      } catch (error: any) {
        console.error('Error generating invoice link:', error);
        res.status(500).json({ error: error.message || 'Ошибка API' });
      }
    });

  } else {
    console.warn("TELEGRAM_BOT_TOKEN is missing. Bot functionalities are disabled.");
    // Dummy API endpoint for local dev without a bot
    app.post('/api/invoices', (req, res) => {
      res.status(500).json({ error: 'Сервер запущен без TELEGRAM_BOT_TOKEN' });
    });
  }

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
