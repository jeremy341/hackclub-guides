import json,asyncio,collections,sys,urllib.request,urllib.error,ssl,concurrent.futures as cf,threading,time
from urllib.parse import urlparse
U=json.load(open('check.json')); H=collections.defaultdict(lambda:threading.Semaphore(4))
UA={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130 Safari/537.36','Accept':'text/html,*/*'}
def one(u):
    with H[urlparse(u).netloc]:
        r=None
        for i in range(2):
            try:
                with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=12) as f:
                    t=f.read(60000).decode('utf8','ignore'); a=t.lower().find('<title'); ti=t[a:a+160].split('>',1)[-1].split('<')[0].strip() if a>=0 else ''
                    return u,f.status,f.url,ti
            except urllib.error.HTTPError as e:
                r=(u,e.code,'','')
                if e.code in(404,410): return r
            except Exception as e: r=(u,type(e).__name__+': '+str(e)[:90],'','')
            time.sleep(1.5)
        return r
with cf.ThreadPoolExecutor(120) as ex: R=list(ex.map(one,U))
json.dump(R,open('results.json','w'),indent=0)
print(collections.Counter(str(r[1])[:30] for r in R).most_common(20))
