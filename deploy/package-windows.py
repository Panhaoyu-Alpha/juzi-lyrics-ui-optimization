"""Bundle the H5 server with an extracted Node.js Windows runtime, including its license."""
from pathlib import Path
import argparse
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('node_dir', type=Path, help='Node 24 Windows x64 folder containing node.exe and LICENSE')
parser.add_argument('output', type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
runtime = args.node_dir
if not (root / 'deploy/node_modules/ws/package.json').is_file():
    parser.error('Run npm ci --prefix deploy first')
if (runtime / 'node.exe').read_bytes()[:2] != b'MZ':
    parser.error('Expected a Windows node.exe')

with zipfile.ZipFile(args.output, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    archive.write(runtime / 'node.exe', 'Juzi/runtime/node.exe')
    archive.write(runtime / 'LICENSE', 'Juzi/runtime/LICENSE')
    patterns = ['*.js', '*.html', '*.css', '*manifest.json', 'release.json',
                'assets/**/*', 'event/**/*', 'licenses/**/*', 'data/*.json', 'lrc/*.lrc',
                'functions/api/**/*.js', 'deploy/server.mjs', 'deploy/node_modules/ws/**/*']
    for pattern in patterns:
        for path in root.glob(pattern):
            if path.is_file():
                archive.write(path, 'Juzi/'+path.relative_to(root).as_posix())
    for name, option in [('Start', ''), ('Start-With-Android', ' --paired')]:
        archive.writestr('Juzi/'+name+'.cmd',
            '@echo off\r\ncd /d "%~dp0"\r\nset "HOST=127.0.0.1"\r\nset "PORT=3000"\r\n'
            '"runtime\\node.exe" "deploy\\server.mjs" --open'+option+'\r\nif errorlevel 1 pause\r\n')
    archive.write(root / 'deploy/Windows.md', 'Juzi/使用说明.md')
