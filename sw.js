/**
 * Service Worker 入口：
 * conf.js 调用 jsproxy_config() 注入配置后加载核心 bundle。
 */
jsproxy_config = (conf) => {
  __CONF__ = conf;
  importScripts(conf.assets_cdn + 'bundle.c33e24c5.js');
};

importScripts('conf.js');
