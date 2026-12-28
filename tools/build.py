"""Preserve the original replacement CLI and imports."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from replacement.common.build import ROOT, build, compile_movie, cues, main, mapping, playlist, stamp

if __name__ == '__main__':
    main()
