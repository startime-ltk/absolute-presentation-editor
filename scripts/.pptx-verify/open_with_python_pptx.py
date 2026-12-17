"""用 python-pptx 真实打开样例 PPTX，验证第三方 OOXML 库能解析。
本机无 PowerPoint / LibreOffice，以此作为“真实软件打开”的替代证据。
"""
import sys
from collections import Counter
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE


def _kind(sh):
    t = sh.shape_type
    if t == MSO_SHAPE_TYPE.TEXT_BOX:
        return "text"
    if t == MSO_SHAPE_TYPE.AUTO_SHAPE:
        return "shape"
    if t == MSO_SHAPE_TYPE.PICTURE:
        return "image"
    if t == MSO_SHAPE_TYPE.LINE:
        return "line"
    if t == MSO_SHAPE_TYPE.TABLE:
        return "table"
    if getattr(sh, "has_table", False):
        return "table"
    if t == MSO_SHAPE_TYPE.GROUP:
        return "group"
    return "other:" + str(t)


path = sys.argv[1]
prs = Presentation(path)
print(f"slides={len(prs.slides)} size={prs.slide_width}x{prs.slide_height}")
total = Counter()
for i, slide in enumerate(prs.slides, 1):
    counts = Counter()
    for sh in slide.shapes:
        kind = _kind(sh)
        if kind == "group":
            for sub in sh.shapes:
                counts["child:" + _kind(sub)] += 1
        counts[kind] += 1
        total[kind] += 1
    print(f"  slide{i}: {dict(counts)}")
print("TOTAL:", dict(total))
