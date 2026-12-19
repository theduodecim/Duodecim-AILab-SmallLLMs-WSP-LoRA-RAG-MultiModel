"""Fast offline unit tests and optional checks of already prepared research assets."""
import json
import statistics
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

import gsm
import run_public as run
import score_public as score
from similarity import corpus, spearman


class EvaluationTests(unittest.TestCase):
    def test_extraction(self):
        self.assertEqual(gsm.answers('result #### -1,234.'), ('-1,234.', '-1,234.'))
        self.assertEqual(gsm.normalize('-1,234.'), '-1234')
        self.assertEqual(gsm.answers(r'Therefore \boxed{42}'), (None, '42'))
        self.assertEqual(gsm.answers('#### 1 and #### 2'), ('1', '2'))
        self.assertEqual(gsm.answers('No number'), (None, None))

    def test_pairing(self):
        self.assertEqual(score.mcnemar(0, 0), 1.)
        self.assertEqual(score.mcnemar(3, 0), .25)
        self.assertEqual(score.mcnemar(2, 2), 1.)
        self.assertEqual(score.compare([0], [1])['relative_pct'], None)
        self.assertEqual(score.compare([1, 0, 1], [0, 1, 0])['losses'], 2)
        with self.assertRaises(ValueError):
            score.compare([1, 1], [0])

    def test_spearman_ties(self):
        x = [1, 1, 5, 2, 2]
        y = [5, 2, 3, 2, 1]
        self.assertAlmostEqual(spearman(np.array(x), np.array(y)),
                               statistics.correlation(x, y, method='ranked'))

    def test_checkpoint_does_not_start_server(self):
        with tempfile.TemporaryDirectory() as d, patch.object(run, 'OUT', Path(d)), \
                patch.object(run, 'dataset', return_value=([(7, 'question')], {})), \
                patch.object(run, 'identity', return_value={}), \
                patch.object(run, 'server', side_effect=AssertionError('GPU should stay idle')):
            path = Path(d)/'ifeval/control'
            path.mkdir(parents=True)
            row = dict(id=7, prompt_sha=run.rt.digest('question'))
            raw = path/'responses.jsonl'
            raw.write_text(json.dumps(row)+'\n')
            with self.assertRaises(ValueError):
                run.generate('ifeval', 'control')
            run.save(path/'protocol.json', dict(
                task='ifeval', n=1, template=run.TEMPLATE, temperature=0, seed=42,
                context_per_slot=run.CONTEXT, slots=run.SLOTS, max_tokens=run.LIMIT,
                endpoint='/v1/chat/completions', cache_prompt=False, stream=False,
                flash=True, user_only=True, offload=99))
            run.generate('ifeval', 'control')
            with self.assertRaises(ValueError):
                run.checkpoint(path, {'different': 'template'})
            raw.write_bytes(raw.read_bytes()*2)
            with self.assertRaises(ValueError):
                run.generate('ifeval', 'control')
            row['prompt_sha'] = 'wrong'
            raw.write_text(json.dumps(row)+'\n')
            with self.assertRaises(ValueError):
                run.generate('ifeval', 'control')

    def test_exclusive_controller(self):
        with tempfile.TemporaryDirectory() as d, patch.object(run, 'OUT', Path(d)):
            with run.single_runner(), self.assertRaises(RuntimeError), run.single_runner():
                self.fail('Concurrent GPU controllers')
            with run.single_runner():
                pass

    @unittest.skipUnless((run.INPUT/'sickr.jsonl.gz').exists(), 'no local corpora')
    def test_exact_overlap(self):
        def norm(text):
            return ''.join(x for x in text.casefold() if x.isalnum())

        meta = run.read(run.D/'Curriculum-train.json')['data']
        replay = run.R/'lora_lab/data/train.jsonl'
        self.assertEqual(run.sha(replay), meta['replay'])
        fine_tune = [x['messages'][0]['content'] for x in run.lines(replay)
                     if x['id'] in meta['replay_ids']]
        for split in ('train', 'valid'):
            path = run.H/'data'/(split+'.jsonl')
            self.assertEqual(run.sha(path), meta[split])
            fine_tune.extend(x['instruction']+'\n'+x['input'] for x in run.lines(path))
        prompts = set(map(norm, fine_tune))
        self.assertEqual(len(prompts), 98)
        examples = [text for _, text in run.dataset('ifeval')[0]]
        examples.extend(r['question'] for r in run.lines(run.INPUT/'gsm8k.jsonl'))
        examples.extend(corpus()[1])
        self.assertTrue(prompts.isdisjoint(map(norm, examples)))


if __name__ == '__main__':
    unittest.main()
