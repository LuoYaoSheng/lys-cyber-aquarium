"""Measure browser-generated A4 pages and their 100 mm line using Poppler."""
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory


def check(file):
    info = subprocess.check_output(["pdfinfo", str(file)], text=True)
    count = int(re.search(r"^Pages:\s+(\d+)", info, re.M)[1])
    assert count == (4 if "multipage" in file.stem else 1), (file, count)
    info = subprocess.check_output(["pdfinfo", "-box", "-f", "1", "-l", str(count), str(file)], text=True)
    page_sizes = re.findall(r"MediaBox:\s+0\.00\s+0\.00\s+([\d.]+)\s+([\d.]+)", info)
    assert len(page_sizes) == count, info
    with TemporaryDirectory() as tmp:
        base = Path(tmp) / "page"
        subprocess.run(["pdftoppm", "-r", "254", "-gray", str(file), str(base)], check=True)
        for (x, y), pgm in zip(page_sizes, sorted(Path(tmp).glob("page-*.pgm")), strict=True):
            wmm, hmm = [float(value) * 25.4 / 72 for value in (x, y)]
            assert abs(wmm - 210) < 0.25 and abs(hmm - 297) < 0.25, (file, wmm, hmm)
            magic, size, maximum, pixels = pgm.read_bytes().split(b"\n", 3)
            width, height = map(int, size.split())
            assert magic == b"P5" and maximum == b"255" and len(pixels) == width * height
            # At 254 dpi each 10 pixels cover 1 mm. The horizontal stroke
            # lies between 8 and 108 mm at y=284 mm. Exclude its end ticks.
            lengths = [
                len(re.findall(rb"[\x00-\x9f]+", pixels[i * width + 75:i * width + 1090]))
                for i in range(2837, 2843)
            ]
            lines = [
                indices for i, runs in zip(range(2837, 2843), lengths) if runs == 1
                if (indices := [j for j in range(75, 1090) if pixels[i * width + j] < 160])
            ]
            line_mm = max(line[-1] - line[0] for line in lines) / 10
            assert abs(line_mm - 100) <= 0.25, (file, line_mm)
            # Expected A4 artwork ends at x<=202 mm and before y=294 mm.
            perimeter = [pixels[:50 * width], pixels[2940 * width:]]
            for row in range(50, 2940):
                perimeter.append(pixels[row * width:row * width + 55])
                perimeter.append(pixels[row * width + 2040:(row + 1) * width])
            assert all(not re.search(rb"[\x00-\x9f]", strip) for strip in perimeter), file
            print(f"PASS {file.name} {pgm.stem} A4 {wmm:.2f} × {hmm:.2f} mm, line {line_mm:.1f} mm, clear margins")


for name in sys.argv[1:]:
    check(Path(name))
