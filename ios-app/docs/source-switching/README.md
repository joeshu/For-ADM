# 换源能力研究（8 站 / 5 个物理后端）

2026-12 对每个片源的换源能力做的逐站研究，全部只读完成、结论均带 `file:line` 证据。

| 文件 | 覆盖 |
|---|---|
| [capabilities-comparison.md](capabilities-comparison.md) | 汇总对比：四层换源矩阵、跨站排名、可改进缺口 |
| [kkapp-ncat-happ.md](kkapp-ncat-happ.md) | 可可影视 / 网飞猫 / 好好看（共用 site-api 基类） |
| [yqk-qntv.md](yqk-qntv.md) | 一起看 / 青柠TV（共用 yqk 适配器） |
| [dyls.md](dyls.md) | 电影猎手（dyls 适配器） |
| [souju.md](souju.md) | 搜剧AI（souju 适配器） |
| [kanju.md](kanju.md) | 看剧AI（kanju 适配器，直连+取票双体系） |

换源分四级：L1 数据线路（API 域名/节点）→ L2 播放线路（playSources）→
L3 集数/时间轴 → L4 播放地址。另有跨站聚合（8 站并发搜索）与直播换源两条独立链路。
