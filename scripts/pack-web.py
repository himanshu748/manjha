"""Package the built offline game as a single reproducible download."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
html = Path('dist/index.html').read_bytes()
if any(marker in html for marker in (b'getUserMedia', b'__smartspectraBridge', b'PRESAGE_API_KEY', b'/* GAME */')):
    raise ValueError("Expected the camera-free web build only")
with ZipFile('docs/Manjha-Rooftop.zip', 'w') as bundle:
    bundle.writestr(ZipInfo('Manjha.html'), html, compress_type=ZIP_DEFLATED)
