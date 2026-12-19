"""Command entry point. Avoid importing score by name because the S3 lab also has score.py."""
import sys
from score_public import score

if __name__ == '__main__':
    for task in sys.argv[1:] or ['ifeval']:
        score(task)
