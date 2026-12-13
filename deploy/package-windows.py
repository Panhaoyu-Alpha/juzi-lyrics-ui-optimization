"""Bundle the H5 server with an extracted Node.js Windows runtime, including its license."""
from pathlib import Path
import argparse
import struct
import hashlib
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('node_dir', type=Path, help='Extracted Node.js Windows runtime, or parent of all three runtime directories')
parser.add_argument('output', type=Path)
parser.add_argument('--universal',metavar='VERSION',help='e.g. 22.24.0')
parser.add_argument('--checksums', type=Path,help='Verified Node SHASUMS256.txt for a universal build')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
runtime = args.node_dir
if not (root / 'deploy/node_modules/ws/package.json').is_file():
    parser.error('Run npm ci --prefix deploy first')
architectures = {'x86': 0x14c, 'x64': 0x8664, 'arm64': 0xaa64}
runtimes = {}
if args.universal:
    if not args.checksums:
        parser.error('Specify --checksums for a universal build')
    sums = {row.split()[1]: row.split()[0] for row in args.checksums.read_text().splitlines() if row.strip()}
    for arch, machine in architectures.items():
        folder = runtime / ('node-v' + args.universal + '-win-' + arch)
        binary = (folder / 'node.exe').read_bytes()
        offset = struct.unpack_from('<I', binary, 60)[0]
        if (binary[:2] != b'MZ' or binary[offset:offset+4] != b'PE\0\0'
                or struct.unpack_from('<H',binary,offset+4)[0] != machine
                or hashlib.sha256(binary).hexdigest() != sums['win-'+arch+'/node.exe']):
            parser.error('Invalid runtime for ' + arch)
        runtimes[arch+'/'] = folder
else:
    if (runtime / 'node.exe').read_bytes()[:2] != b'MZ':
        parser.error('Expected a Windows node.exe')
    runtimes[''] = runtime

launcher = r'''@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
set "HOST=127.0.0.1"
set "PORT=3000"
set "machine=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "machine=%PROCESSOR_ARCHITEW6432%"
set "runtime="
if /i "%machine%"=="x86" set "runtime=x86"
if /i "%machine%"=="AMD64" set "runtime=x64"
if /i "%machine%"=="ARM64" set "runtime=arm64"
if not defined runtime (
    echo Unsupported Windows architecture.
    pause
    exit /b 1
)
if not exist "runtime\%runtime%\node.exe" (
    echo Extract the entire Juzi folder before starting.
    pause
    exit /b 1
)
echo Juzi - Windows %runtime%
"runtime\%runtime%\node.exe" --use-env-proxy "deploy\server.mjs" --open@OPTIONS@
set "status=%ERRORLEVEL%"
popd
if not "%status%"=="0" pause
exit /b %status%
'''

with zipfile.ZipFile(args.output, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for prefix, folder in runtimes.items():
        for file in ('node.exe','LICENSE'):
            archive.write(folder / file,'Juzi/runtime/'+prefix+file)
    patterns = ['*.js', '*.html', '*.css', '*manifest.json', 'release.json',
                'assets/**/*', 'event/**/*', 'licenses/**/*', 'data/*.json', 'lrc/*.lrc',
                'functions/api/**/*.js', 'deploy/server.mjs', 'deploy/node_modules/ws/**/*']
    for pattern in patterns:
        for path in root.glob(pattern):
            if path.is_file():
                archive.write(path, 'Juzi/'+path.relative_to(root).as_posix())
    for name, option in [('Start', ''), ('Start-With-Android', ' --paired'), ('Start-Festival', ' --festival')]:
        script = launcher.replace('@OPTIONS@',option)
        if not args.universal:
            script = script.replace('runtime\\%runtime%\\','runtime\\')
        archive.writestr('Juzi/'+name+'.cmd',script.replace('\n','\r\n').encode('ascii'))
    archive.write(root / 'deploy/Windows.md', 'Juzi/使用说明.md')
