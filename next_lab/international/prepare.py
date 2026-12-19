"""Fetch only the pinned public inputs and isolated IFEval scorer if missing."""
import argparse
import importlib.metadata
import subprocess
import sys
import urllib.request
import zipfile

from run_public import IF_REV, IF_HASH, INPUT, OUT, check, sha

GSM_REV = '3101c7d5072418e28b9008a6636bde82a006892c'
SICK_REV = '20a6d6f312dd54037fe07a32d58e5e168867909d'
ROOT = 'https://raw.githubusercontent.com/'
GOOGLE = ROOT + f'google-research/google-research/{IF_REV}/instruction_following_eval/'
OPENAI = ROOT + f'openai/grade-school-math/{GSM_REV}/grade_school_math/data/'
IF_DIR = 'instruction_following_eval/'
SCORER = {
    'evaluation_lib.py': '35decc06000718487f44d7deafa6d3f48a8ec0886281edf40162c0265b7d248c',
    'instructions_registry.py': 'ec92d72c264f6d906978613085db262356174300370a3fffe6fefd5969ce9cfc',
    'instructions_util.py': 'a73797261eee5bf447e279d82a2b700b1bdd3cb1193412dbab1270a85832bc6b',
    'instructions.py': '60e086f5342a03ce8e18b64bbcccf86308f523c08aa826707a562150a52f3edf'
}
ASSETS = {
    'ifeval': {
        IF_DIR+'input_data.jsonl': (GOOGLE+'data/input_data.jsonl', IF_HASH),
        **{IF_DIR+name: (GOOGLE+name, digest) for name, digest in SCORER.items()},
        'punkt_tab.zip': (ROOT+'nltk/nltk_data/550b6625bcef1f2abff2ff770a5a0d272c9c6b2a/packages/tokenizers/punkt_tab.zip',
                          'e57f64187974277726a3417ca6f181ec5403676c717672eef6a748a7b20e0106'),
    },
    'sickr': {
        'sickr.jsonl.gz': (f'https://huggingface.co/datasets/mteb/sickr-sts/resolve/{SICK_REV}/test.jsonl.gz',
                           '92d0f895b7337345b96319b33ed0e327e924a96d4451737526fcdf225d981ae0')
    },
    'gsm8k': {
        'gsm8k.jsonl': (OPENAI+'test.jsonl', '3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14'),
        'train.jsonl': (OPENAI+'train.jsonl', '17f347dc51477c50d4efb83959dbb7c56297aba886e5544ee2aaed3024813465')
    }
}
DEPS = ('absl-py==2.5.1 langdetect==1.0.9 nltk==3.10.4 immutabledict==4.3.1 '
        'click==8.5.1 cloudpickle==3.1.3 colorama==0.4.6 defusedxml==0.7.1 joblib==1.6.0 '
        'regex==2026.12.19 six==1.17.0 tqdm==4.70.2').split()


def verify(task, fetch=False):
    for name, (url, expected) in ASSETS[task].items():
        path = INPUT/name
        if fetch and not path.exists():
            path.parent.mkdir(exist_ok=True, parents=True)
            tmp = path.with_suffix('.partial')
            print('Downloading', name)
            with urllib.request.urlopen(url, timeout=60) as response:
                tmp.write_bytes(response.read())
            check(sha(tmp) == expected, 'Digest mismatch '+name)
            tmp.replace(path)
        check(sha(path) == expected, 'Digest mismatch '+name)
    if task != 'ifeval':
        return
    deps = OUT/'deps'
    if fetch and not deps.exists():
        subprocess.run([sys.executable, '-m', 'pip', 'install', '--target', str(deps), *DEPS], check=True)
    installed = {dist.name.lower().replace('_', '-')+'=='+dist.version
                 for dist in importlib.metadata.distributions(path=[str(deps)])}
    check(set(DEPS) <= installed, f'Check isolated scorer dependencies {set(DEPS)-installed}')
    with zipfile.ZipFile(INPUT/'punkt_tab.zip') as archive:
        for entry in archive.namelist():
            if entry.startswith('punkt_tab/english/') and not entry.endswith('/'):
                path = INPUT/'tokenizers'/entry
                raw = archive.read(entry)
                if not path.exists():
                    path.parent.mkdir(exist_ok=True, parents=True)
                    path.write_bytes(raw)
                check(path.read_bytes() == raw, 'Punkt data changed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--fetch', action='store_true', help='Allow fetching missing assets')
    args = parser.parse_args()
    for task in ASSETS:
        verify(task, args.fetch)
        print(task, 'verified')
