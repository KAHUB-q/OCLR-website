import shard0 from "./zh-Hans/0.json" with { type: "json" };
import shard1 from "./zh-Hans/1.json" with { type: "json" };
import shard2 from "./zh-Hans/2.json" with { type: "json" };
import shard3 from "./zh-Hans/3.json" with { type: "json" };
import shard4 from "./zh-Hans/4.json" with { type: "json" };
import shard5 from "./zh-Hans/5.json" with { type: "json" };
import shard6 from "./zh-Hans/6.json" with { type: "json" };
import shard7 from "./zh-Hans/7.json" with { type: "json" };
import shard8 from "./zh-Hans/8.json" with { type: "json" };
import shard9 from "./zh-Hans/9.json" with { type: "json" };
import sharda from "./zh-Hans/a.json" with { type: "json" };
import shardb from "./zh-Hans/b.json" with { type: "json" };
import shardc from "./zh-Hans/c.json" with { type: "json" };
import shardd from "./zh-Hans/d.json" with { type: "json" };
import sharde from "./zh-Hans/e.json" with { type: "json" };
import shardf from "./zh-Hans/f.json" with { type: "json" };

const messages: { ui: Record<string, string> } = {
  ui: {
    ...shard0,
    ...shard1,
    ...shard2,
    ...shard3,
    ...shard4,
    ...shard5,
    ...shard6,
    ...shard7,
    ...shard8,
    ...shard9,
    ...sharda,
    ...shardb,
    ...shardc,
    ...shardd,
    ...sharde,
    ...shardf,
  },
};

export default messages;
