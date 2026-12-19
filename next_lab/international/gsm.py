"""GSM8K main, five fixed training examples. No fitting, calculators or tools."""
import random
import re

from run_public import INPUT, check, lines, sha
from prepare import GSM_REV, verify

STOPS = ['Question:', '</s>', '<|im_end|>']


def question(item):
    return 'Question: '+item['question']+'\nAnswer:'


def examples():
    verify('gsm8k')
    train = lines(INPUT/'train.jsonl')
    test = lines(INPUT/'gsm8k.jsonl')
    check((len(train), len(test)) == (7473, 1319), 'Unexpected GSM8K count')
    ids = random.Random(1234).sample(range(len(train)), 5)
    check(ids == [6374, 3610, 957, 61, 742], 'Changed example selection')
    prefix = ''.join(question(train[i])+' '+train[i]['answer']+'\n\n' for i in ids)
    prompts = [(i, prefix+question(r)) for i, r in enumerate(test)]
    check(not ({train[i]['question'] for i in ids} & {r['question'] for r in test}),
          'Demonstration overlaps test question')
    return prompts, dict(revision=GSM_REV, data=sha(INPUT/'gsm8k.jsonl'), split='test', shots=5,
                         train_sha=sha(INPUT/'train.jsonl'), shot_seed=1234, shot_ids=ids, stop=STOPS,
                         format_reference='lm-evaluation-harness ddd67220430a2470529f25fd5c05a576ca1057a0')


def answers(text):
    # lm-eval gsm8k v3.0 filters. The second is a diagnostic, not a substitute for strict.
    strict = re.search(r'#### (\-?[0-9\.,]+)', text)
    loose = re.findall(r'(-?[$0-9.,]{2,})|(-?[0-9]+)', text)
    return (strict[1] if strict else None, ''.join(loose[-1]) if loose else None)


def normalize(value):
    return None if value is None else value.replace(',', '').replace('$', '').removesuffix('.')


def grade(rows):
    result = {'strict': [], 'flexible': [], 'marker': []}
    for row, gold in zip(rows, lines(INPUT/'gsm8k.jsonl'), strict=True):
        target = normalize(gold['answer'].rsplit('#### ', 1)[1].strip())
        strict, loose = answers(row['raw'])
        result['strict'].append(int(normalize(strict) == target))
        result['flexible'].append(int(normalize(loose) == target))
        result['marker'].append(int(strict is not None))
    return result
