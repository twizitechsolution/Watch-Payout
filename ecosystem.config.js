module.exports = {
  apps: [
    {
      name: 'watchpayout',
      script: 'server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: 3100
      }
    }
  ]
};
