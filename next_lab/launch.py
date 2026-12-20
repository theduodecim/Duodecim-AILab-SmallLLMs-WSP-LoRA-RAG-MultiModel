"""Loopback only, one server, no downloads. Ctrl+C to finish."""
import argparse,socket,subprocess,sys
from measure import H,rt,register,sha,read,D
cli=argparse.ArgumentParser()
cli.add_argument('--variant',help='Omit to use the locked experimental candidate. v10 is the WSP reference.')
cli.add_argument('--port',type=int,default=8091)
cli.add_argument('--check',action='store_true')
cli.add_argument('--studio',action='store_true',help='Stop this server on desktop controller EOF')
cli.add_argument('--embeddings',action='store_true')
cli.add_argument('--parallel',type=int,choices=[1,2,4,8],default=1)
cli.add_argument('--batch',type=int,choices=[512,1024,2048],default=512)
a=cli.parse_args()
lock=read(H/'locked.json')
v=a.variant or lock['selected']
if v not in lock['models']:cli.error('Valid models: '+', '.join(lock['models']))
path=register(v)
if sha(path)!=lock['models'][v] or sha(rt.SERVER)!=read(D/f'{v}-dev.json')['engine']:raise RuntimeError('Hash mismatch')
print(v,path.name,lock['models'][v],flush=True)
if not a.check:
    if not 1024<=a.port<=65535:cli.error('Use port 1024..65535')
    if rt.vram()>=3000:raise RuntimeError('GPU busy. Release teacher before serving.')
    with socket.socket() as s:s.bind(('127.0.0.1',a.port))
    cmd=[str(rt.SERVER),'-m',str(path),'-ngl','99','-fa','on','-c','4096','-np',str(a.parallel),'--host','127.0.0.1','--port',str(a.port)]
    if a.embeddings:cmd.extend(['--embeddings','--pooling','mean','-b',str(a.batch),'-ub',str(a.batch)])
    print(f'http://127.0.0.1:{a.port}/v1',flush=True)
    if a.studio:
        import os, threading, psutil
        if any((p.info['name'] or '').lower() == rt.SERVER.name.lower()
               for p in psutil.process_iter(['name'])):
            raise RuntimeError('Another llama-server is running')
        with subprocess.Popen(cmd,cwd=rt.SERVER.parent,stdin=subprocess.DEVNULL) as server:
            def watch_controller():
                try:
                    os.read(sys.stdin.fileno(), 1)
                finally:
                    if server.poll() is None:
                        server.terminate()
            threading.Thread(target=watch_controller,daemon=True).start()
            server.wait()
    else:
        try:subprocess.run(cmd,cwd=rt.SERVER.parent,check=True)
        except KeyboardInterrupt:pass
