import shard0 from "./en/0.json" with { type: "json" };
import shard1 from "./en/1.json" with { type: "json" };
import shard2 from "./en/2.json" with { type: "json" };
import shard3 from "./en/3.json" with { type: "json" };
import shard4 from "./en/4.json" with { type: "json" };
import shard5 from "./en/5.json" with { type: "json" };
import shard6 from "./en/6.json" with { type: "json" };
import shard7 from "./en/7.json" with { type: "json" };
import shard8 from "./en/8.json" with { type: "json" };
import shard9 from "./en/9.json" with { type: "json" };
import sharda from "./en/a.json" with { type: "json" };
import shardb from "./en/b.json" with { type: "json" };
import shardc from "./en/c.json" with { type: "json" };
import shardd from "./en/d.json" with { type: "json" };
import sharde from "./en/e.json" with { type: "json" };
import shardf from "./en/f.json" with { type: "json" };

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
