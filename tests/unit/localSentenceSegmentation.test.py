from pathlib import Path
from runpy import run_path

worker = run_path(str(Path(__file__).resolve().parents[2] / 'resources/local_translation_worker.py'))
split = worker['split_sentences']
passed = 0

# Each sentence of a CJK dialogue block becomes its own model segment.
assert split('こんにちは、旅人さん。今日はいい天気ですね。') == [
    ('こんにちは、旅人さん。', ''), ('今日はいい天気ですね。', '')]
passed += 1
assert split('「待って！」本当に？うん') == [('「待って！」', ''), ('本当に？', ''), ('うん', '')]
passed += 1
assert split('えっ!?嘘でしょ…') == [('えっ!?', ''), ('嘘でしょ…', '')]
passed += 1
# Existing whitespace between sentences is kept instead of an inserted space.
assert split('はい。 いいえ。') == [('はい。', ' '), ('いいえ。', '')]
passed += 1
# Single sentences, labels and English text are not split.
for text in ['村人', 'こんにちは。', 'Hello there. How are you?', '100!?']:
    assert split(text) == [(text, '')], text
    passed += 1
print('pass=%d fail=0' % passed)
