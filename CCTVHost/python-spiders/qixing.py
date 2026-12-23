# coding = utf-8
# !/usr/bin/python

"""
"""

from Crypto.Util.Padding import unpad
from Crypto.Util.Padding import pad
from urllib.parse import unquote
from Crypto.Cipher import ARC4
from urllib.parse import quote
from base.spider import Spider
from Crypto.Cipher import AES
from bs4 import BeautifulSoup
from base64 import b64decode
import urllib.request
import urllib.parse
import binascii
import requests
import base64
import json
import time
import sys
import re
import os
import uuid
import tempfile
import hashlib

sys.path.append('..')

xurl = "https://app.whjzjx.cn"

headers = {
    'User-Agent': 'Linux; Android 12; Pixel 3 XL) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/98.0.4758.101 Mobile Safari/537.36'
          }

headerf = {
    "platform": "1",
    "user_agent": "Mozilla/5.0 (Linux; Android 9; V1938T Build/PQ3A.190705.08211809; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/91.0.4472.114 Safari/537.36",
    "content-type": "application/json; charset=utf-8"
          }

# 登录改为懒加载：导入模块时不联网；首次调 API 前登录并缓存 token。
# 原先模块级登录一旦失败（超时/解密失败）整个蜘蛛无法导入，
# 且详情接口非 200 时 detailContent 会因 data 未赋值抛 UnboundLocalError。
_LOGIN_KEY = "B@ecf920Od8A4df7"
_LOGIN_DEVICE = {
    "device": "2a50580e69d38388c94c93605241fb306",
    "package_name": "com.jz.xydj",
    "android_id": "ec1280db12795506",
    "install_first_open": True,
    "first_install_time": 1752505243345,
    "last_update_time": 1752505243345,
    "report_link_url": "",
    "authorization": "",
}
_login_token_cache = {'token': None}


def _device_file():
    d = os.path.dirname(os.path.abspath(__file__))
    if not os.access(d, os.W_OK):
        d = tempfile.gettempdir()
    return os.path.join(d, '.whjzjx_device.json')


def _new_device():
    return (hashlib.md5(uuid.uuid4().hex.encode('utf-8')).hexdigest(),
            hashlib.md5(uuid.uuid4().hex.encode('utf-8')).hexdigest()[:16])


def _ensure_device():
    dev, aid = None, None
    try:
        with open(_device_file(), 'r', encoding='utf-8') as f:
            d = json.load(f)
            dev, aid = d.get('device'), d.get('android_id')
    except Exception:
        pass
    if not dev or not aid:
        dev, aid = _new_device()
        try:
            with open(_device_file(), 'w', encoding='utf-8') as f:
                json.dump({'device': dev, 'android_id': aid}, f)
        except Exception:
            pass
    if _LOGIN_DEVICE.get('device') != dev or _LOGIN_DEVICE.get('android_id') != aid:
        _LOGIN_DEVICE['device'] = dev
        _LOGIN_DEVICE['android_id'] = aid


def _rotate_device():
    dev, aid = _new_device()
    _LOGIN_DEVICE['device'] = dev
    _LOGIN_DEVICE['android_id'] = aid
    _login_token_cache['token'] = None
    headerx['authorization'] = ''
    try:
        with open(_device_file(), 'w', encoding='utf-8') as f:
            json.dump({'device': dev, 'android_id': aid}, f)
    except Exception:
        pass


def _is_banned_or_unauth(data):
    if not isinstance(data, dict):
        return False
    code = str(data.get('code') or '')
    msg = str(data.get('msg') or '')
    return (code in ('FromValidate', '1040401') or '账号已被禁用' in msg
            or 'token check fail' in msg)


def _login_token():
    if _login_token_cache['token']:
        return _login_token_cache['token']
    _ensure_device()
    payload = dict(_LOGIN_DEVICE)
    payload['timestamp'] = int(time.time() * 1000)
    plain = json.dumps(payload, separators=(',', ':'), ensure_ascii=False)
    cipher = AES.new(_LOGIN_KEY.encode('utf-8'), AES.MODE_ECB)
    encrypted = base64.b64encode(cipher.encrypt(pad(plain.encode('utf-8'), AES.block_size))).decode('utf-8')
    last_error = None
    for _ in range(2):
        try:
            response = requests.post("https://u.shytkjgs.com/user/v3/account/login", headers=headerf, data=encrypted, timeout=20)
            response_data = response.json()
            token = (response_data.get('data') or {}).get('token')
            if token:
                _login_token_cache['token'] = token
                return token
            last_error = ValueError('登录接口未返回 token：%s' % (response.text[:200],))
        except Exception as exc:  # noqa: BLE001 - 登录失败由调用方感知
            last_error = exc
    raise RuntimeError('%s登录失败：%s' % (STATION_NAME, last_error))


def _ensure_headerx():
    if not headerx.get('authorization'):
        headerx['authorization'] = _login_token()


# 2026-12-14 修：app.whjzjx.cn 首个请求常 7-18 秒才回（本机出口慢），旧代码
# 单次 20 秒、无重试，分类/搜索/详情动不动 ReadTimeout；且 v2 详情、v3 搜索
# 接口已下线（统一回 405 阿里云网关页），v1 详情、v2 搜索仍活。
# 统一走这里：25 秒超时，超时/断连只重试 1 次；HTTP 状态不重试。
_API_TIMEOUT = 25


def _api_get(url):
    for attempt in range(3):
        _ensure_headerx()
        try:
            r = requests.get(url=url, headers=headerx, timeout=_API_TIMEOUT)
            r.encoding = "utf-8"
            if r.status_code != 200:
                return None
            data = r.json()
            if _is_banned_or_unauth(data) and attempt < 2:
                _rotate_device()
                continue
            return data
        except Exception:
            continue
    return None


def _api_post(url, payload):
    for attempt in range(3):
        _ensure_headerx()
        try:
            r = requests.post(url=url, headers=headerx, json=payload, timeout=_API_TIMEOUT)
            r.encoding = "utf-8"
            if r.status_code != 200:
                return None
            data = r.json()
            if _is_banned_or_unauth(data) and attempt < 2:
                _rotate_device()
                continue
            return data
        except Exception:
            continue
    return None


STATION_NAME = "七星短剧"

headerx = {
    'authorization': '',
    'platform': '1',
    'version_name': '3.8.3.1'
          }

class Spider(Spider):
    global xurl
    global headerx
    global headers

    def getName(self):
        return "首页"

    def init(self, extend):
        pass

    def isVideoFormat(self, url):
        pass

    def manualVideoCheck(self):
        pass

    def extract_middle_text(self, text, start_str, end_str, pl, start_index1: str = '', end_index2: str = ''):
        if pl == 3:
            plx = []
            while True:
                start_index = text.find(start_str)
                if start_index == -1:
                    break
                end_index = text.find(end_str, start_index + len(start_str))
                if end_index == -1:
                    break
                middle_text = text[start_index + len(start_str):end_index]
                plx.append(middle_text)
                text = text.replace(start_str + middle_text + end_str, '')
            if len(plx) > 0:
                purl = ''
                for i in range(len(plx)):
                    matches = re.findall(start_index1, plx[i])
                    output = ""
                    for match in matches:
                        match3 = re.search(r'(?:^|[^0-9])(\d+)(?:[^0-9]|$)', match[1])
                        if match3:
                            number = match3.group(1)
                        else:
                            number = 0
                        if 'http' not in match[0]:
                            output += f"#{match[1]}${number}{xurl}{match[0]}"
                        else:
                            output += f"#{match[1]}${number}{match[0]}"
                    output = output[1:]
                    purl = purl + output + "$$$"
                purl = purl[:-3]
                return purl
            else:
                return ""
        else:
            start_index = text.find(start_str)
            if start_index == -1:
                return ""
            end_index = text.find(end_str, start_index + len(start_str))
            if end_index == -1:
                return ""

        if pl == 0:
            middle_text = text[start_index + len(start_str):end_index]
            return middle_text.replace("\\", "")

        if pl == 1:
            middle_text = text[start_index + len(start_str):end_index]
            matches = re.findall(start_index1, middle_text)
            if matches:
                jg = ' '.join(matches)
                return jg

        if pl == 2:
            middle_text = text[start_index + len(start_str):end_index]
            matches = re.findall(start_index1, middle_text)
            if matches:
                new_list = [f'{item}' for item in matches]
                jg = '$$$'.join(new_list)
                return jg

    def homeContent(self, filter):
        result = {}
        result = {"class": [{"type_id": "1", "type_name": "七星剧场"},
                            {"type_id": "3", "type_name": "七星新剧"},
                            {"type_id": "2", "type_name": "七星热播"},
                            {"type_id": "7", "type_name": "七星星选"},
                            {"type_id": "5", "type_name": "七星阳光"}],
                  }

        return result

    def homeVideoContent(self):
        videos = []

        url= f'{xurl}/v1/theater/home_page?theater_class_id=1&class2_id=4&page_num=1&page_size=24'
        data = _api_get(url)
        if data:

            for vod in (data.get('data') or {}).get('list') or []:

                name = vod['theater']['title']

                id = vod['theater']['id']

                pic = vod['theater']['cover_url']

                remark = vod['theater'].get('play_amount_str') or ''

                video = {
                    "vod_id": id,
                    "vod_name": name,
                    "vod_pic": pic,
                    "vod_remarks": remark
                        }
                videos.append(video)

        result = {'list': videos}
        return result

    def categoryContent(self, cid, pg, filter, ext):
        result = {}
        videos = []

        url = f'{xurl}/v1/theater/home_page?theater_class_id={cid}&page_num={pg}&page_size=24'
        data = _api_get(url)
        if data:

            for vod in (data.get('data') or {}).get('list') or []:

                name = vod['theater']['title']

                id = vod['theater']['id']

                pic = vod['theater']['cover_url']

                remark = vod['theater'].get('theme') or ''

                video = {
                    "vod_id": id,
                    "vod_name": name,
                    "vod_pic": pic,
                    "vod_remarks": remark
                        }
                videos.append(video)

        result = {'list': videos}
        result['page'] = pg
        result['pagecount'] = 9999
        result['limit'] = 90
        result['total'] = 999999
        return result

    def detailContent(self, ids):
        did = ids[0]
        result = {}
        videos = []
        xianlu = ''
        bofang = ''

        # v2 详情已下线（405），改走 v1；v1 同样回 theaters/son_video_url。
        url = f'{xurl}/v1/theater_parent/detail?theater_parent_id={did}'
        data = _api_get(url)
        # data 为 None（接口非 200、token 失效回 Unauthorized）时不再抛
        # UnboundLocalError：退回备用线路，没有则返回空列表。
        dd = data.get('data') if isinstance(data, dict) else None
        if not isinstance(dd, dict):
            dd = {}

        # 备用线路文件只在正路无剧集时才取：旧代码每次详情都先拉它，
        # 该文件现已 403，空耗约 13 秒还拖慢详情。
        code = ''
        if not dd.get('theaters') and not dd.get('video_url'):
            try:
                response = requests.get('https://fs-im-kefu.7moor-fs1.com/ly/4d2c3f00-7d4c-11e5-af15-41bf63ae4ea0/1732707176882/jiduo.txt', timeout=10)
                response.encoding = 'utf-8'
                code = response.text if response.status_code == 200 else ''
            except Exception:
                code = ''
        name = self.extract_middle_text(code, "s1='", "'", 0)
        Jumps = self.extract_middle_text(code, "s2='", "'", 0)

        content = '剧情：' + (dd.get('introduction') or '')

        tags = dd.get('desc_tags') or []
        area = tags[0] if tags else ''

        remarks = dd.get('filing') or ''

        # 修复剧集只有一集的问题 - 检查theaters数据是否存在且不为空
        if dd.get('theaters'):
            for sou in dd['theaters']:
                if not isinstance(sou, dict):
                    continue
                id = sou.get('son_video_url') or ''
                name = sou.get('num') or ''
                if not id:
                    continue
                bofang = bofang + str(name) + '$' + id + '#'

            bofang = bofang[:-1] if bofang.endswith('#') else bofang
            xianlu = '七星'
        else:
            # 如果没有theaters数据，检查是否有单个视频URL
            if dd.get('video_url'):
                bofang = '1$' + dd['video_url']
                xianlu = '七星'
            else:
                bofang = Jumps
                xianlu = '1'

        if not bofang:
            result['list'] = videos
            return result

        videos.append({
            "vod_id": did,
            "vod_content": content,
            "vod_remarks": remarks,
            "vod_area": area,
            "vod_play_from": xianlu,
            "vod_play_url": bofang
                     })

        result['list'] = videos
        return result

    def playerContent(self, flag, id, vipFlags):

        result = {}
        result["parse"] = 0
        result["playUrl"] = ''
        result["url"] = id
        result["header"] = headers
        return result

    def searchContentPage(self, key, quick, page):
        result = {}
        videos = []

        payload = {
            "text": key
                  }

        # v3 搜索已下线（405），改走 v2；v2 回 data.search_data（无 theater 包裹）。
        url = f"{xurl}/v2/search"
        data = _api_post(url, payload)
        if data:
            _d = data.get('data') or {}
            _rows = _d.get('search_data')
            if _rows is None:
                _rows = (_d.get('theater') or {}).get('search_data') or []
            for vod in _rows or []:

                name = vod['title']

                id = vod['id']

                pic = vod['cover_url']

                remark = vod['score_str']

                video = {
                    "vod_id": id,
                    "vod_name": name,
                    "vod_pic": pic,
                    "vod_remarks": remark
                        }
                videos.append(video)

        result['list'] = videos
        result['page'] = page
        result['pagecount'] = 9999
        result['limit'] = 90
        result['total'] = 999999
        return result

    def searchContent(self, key, quick, pg="1"):
        return self.searchContentPage(key, quick, '1')

    def localProxy(self, params):
        if params['type'] == "m3u8":
            return self.proxyM3u8(params)
        elif params['type'] == "media":
            return self.proxyMedia(params)
        elif params['type'] == "ts":
            return self.proxyTs(params)
        return None
