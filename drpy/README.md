# drpy 站源

TVBox / 影视仓等支持 drpy 的宿主可直接引用本目录文件的 raw 地址。

- `dashixiong-v7.js` — 大师兄 V7 秒播（AppV7Dsx）。配置、请求加密、响应解密、解析结果解密
  全部经 wex 站的 `appv7/crypto.php` 服务端完成；`video_detail` 会携带
  `sign_md5 / apk_path / apk_length`（缺失会被服务端判为破解版）。
  线路解析失败但已拿到播放地址时返回 `parse:1`，交给播放器直接尝试。

订阅地址：

```
https://raw.githubusercontent.com/joeshu/For-ADM/data/drpy/dashixiong-v7.js
```

对应的 CCTVHost Python 版在 `CCTVHost/python-spiders/dashixiong.py`，已登记进 `CCTVHost/For-ADM.json`。
