/**
 * jsproxy 配置
 *
 * node_map     代理节点映射，每个节点包含显示名称、可选 hidden 与线路权重
 * node_default 默认节点 ID
 * assets_cdn   静态资源目录
 * index_path   首页文件名（位于 assets_cdn 下）
 * direct_host_list CORS 直连白名单文件名
 */
jsproxy_config({
  ver: 110,

  static_boost: {
    enable: true,
    ver: 62,
  },

  node_map: {
    mysite: {
      label: '当前站点',
      lines: {
        [location.host]: 1,
      },
    },
  },

  node_default: 'mysite',

  assets_cdn: 'assets/',
  index_path: 'index_v3.html',
  direct_host_list: 'cors_v1.txt',
});
