// core/config.js —— 公开配置
// publishable key 本来就会出现在前端源码里，可以提交进仓库；
// 不要把 secret key / service_role key / 数据库密码写进这里。

export const SUPABASE_URL = "https://cjwwygvikcywyebbdojp.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Snzt35C4O3yt9wPrE0m0mg_oJynKlO_";
export const TABLE = "planner_docs";

// 默认主页（可被 localStorage 里的 daily-planner:settings.home 覆盖，在「同步与账号」页可改）
export const DEFAULT_HOME = "today";
