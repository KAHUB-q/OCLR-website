import shard0 from "./zh-Hant/0.json" with { type: "json" };
import shard1 from "./zh-Hant/1.json" with { type: "json" };
import shard2 from "./zh-Hant/2.json" with { type: "json" };
import shard3 from "./zh-Hant/3.json" with { type: "json" };
import shard4 from "./zh-Hant/4.json" with { type: "json" };
import shard5 from "./zh-Hant/5.json" with { type: "json" };
import shard6 from "./zh-Hant/6.json" with { type: "json" };
import shard7 from "./zh-Hant/7.json" with { type: "json" };
import shard8 from "./zh-Hant/8.json" with { type: "json" };
import shard9 from "./zh-Hant/9.json" with { type: "json" };
import sharda from "./zh-Hant/a.json" with { type: "json" };
import shardb from "./zh-Hant/b.json" with { type: "json" };
import shardc from "./zh-Hant/c.json" with { type: "json" };
import shardd from "./zh-Hant/d.json" with { type: "json" };
import sharde from "./zh-Hant/e.json" with { type: "json" };
import shardf from "./zh-Hant/f.json" with { type: "json" };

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
