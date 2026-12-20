// PM2: pm2 start ecosystem.config.js && pm2 save && pm2 startup
module.exports = {
  apps: [
    {
      name: 'ketmon-bots',
      script: 'src/index.js',
      instances: 1, // long polling — faqat 1 ta nusxa
      autorestart: true,
      max_restarts: 20,
      restart_delay: 3000,
      env: { NODE_ENV: 'production' },
    },
  ],
};
