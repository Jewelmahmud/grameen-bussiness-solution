const { createProxyMiddleware } = require('http-proxy-middleware');

/**
 * Proxy /api to the backend server to avoid CORS when REACT_APP_USE_CORS=true.
 * In development, the app sends requests to same-origin /api/v1/... and this
 * forwards them to REACT_APP_STAGGING_SERVER or REACT_APP_LOCAL_SERVER.
 */
module.exports = function (app) {
  const target =
    process.env.REACT_APP_USE_SERVER === 'staging'
      ? process.env.REACT_APP_STAGGING_SERVER
      : process.env.REACT_APP_LOCAL_SERVER;

  if (target) {
    app.use(
      '/api',
      createProxyMiddleware({
        target,
        changeOrigin: true,
        secure: process.env.REACT_APP_USE_SERVER === 'staging',
      })
    );
  }
};
