"""Build the submission README.pdf from README.md (requires reportlab)."""
from pathlib import Path
import html
import re
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Preformatted, KeepTogether, Table, TableStyle

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT / 'README.md').read_text(encoding='utf-8')
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleBP', parent=styles['Title'], fontName='Helvetica-Bold', fontSize=19,
                          leading=23, textColor=colors.HexColor('#163047'), spaceAfter=9))
styles.add(ParagraphStyle(name='H2BP', parent=styles['Heading2'], fontName='Helvetica-Bold', fontSize=11,
                          leading=13, textColor=colors.HexColor('#17617A'), spaceBefore=9, spaceAfter=4))
styles.add(ParagraphStyle(name='BodyBP', parent=styles['BodyText'], fontName='Helvetica', fontSize=8.5,
                          leading=11.2, spaceAfter=4))
styles.add(ParagraphStyle(name='CodeBP', fontName='Courier', fontSize=6.5, leading=9,
                          leftIndent=8, rightIndent=8, backColor=colors.HexColor('#F1F5F7'),
                          borderPadding=6, spaceAfter=7))
styles.add(ParagraphStyle(name='CellBP', parent=styles['BodyText'], fontName='Helvetica', fontSize=6.8,
                          leading=8.8, spaceAfter=0, wordWrap='CJK'))
styles.add(ParagraphStyle(name='CellHeaderBP', parent=styles['BodyText'], fontName='Helvetica-Bold', fontSize=7,
                          leading=9, textColor=colors.white, spaceAfter=0))

def inline(text):
    codes = []
    def keep_code(match):
        codes.append(f'<font name="Courier">{html.escape(match.group(1))}</font>')
        return f'\x00CODE{len(codes) - 1}\x00'
    text = re.sub(r'`([^`]+)`', keep_code, text)
    text = html.escape(text)
    text = re.sub(r'\[([^]]+)\]\(([^)]+)\)', r'\1 (\2)', text)
    text = re.sub(r'\*\*([^*]+)\*\*', r'<b>\1</b>', text)
    text = re.sub(r'\*([^*]+)\*', r'<i>\1</i>', text)
    text = (text.replace('→', '->').replace('≥', '&gt;=').replace('–', '-')
            .replace('—', '-'))
    for idx, snippet in enumerate(codes):
        text = text.replace(f'\x00CODE{idx}\x00', snippet)
    return text

def parse_table_row(line):
    return [cell.strip() for cell in line.strip().strip('|').split('|')]

def is_separator_row(cells):
    return all(re.fullmatch(r':?-{3,}:?', c) for c in cells)

def build_table(rows):
    parsed = [parse_table_row(r) for r in rows]
    parsed = [r for r in parsed if not is_separator_row(r)]
    if not parsed:
        return None
    ncols = max(len(r) for r in parsed)
    data = []
    for idx, row in enumerate(parsed):
        padded = row + [''] * (ncols - len(row))
        style = styles['CellHeaderBP'] if idx == 0 else styles['CellBP']
        data.append([Paragraph(inline(cell), style) for cell in padded])
    usable_width = A4[0] - 34 * mm
    if ncols == 6:
        weights = [0.13, 0.16, 0.19, 0.15, 0.19, 0.18]
        col_widths = [usable_width * w for w in weights]
    else:
        col_widths = [usable_width / ncols] * ncols
    tbl = Table(data, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#163047')),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F5F8FA')]),
        ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#C5D2DA')),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ('LEFTPADDING', (0, 0), (-1, -1), 4),
        ('RIGHTPADDING', (0, 0), (-1, -1), 4),
    ]))
    return tbl

story = []
code = []
table_lines = []
in_code = False

def flush_table():
    if table_lines:
        tbl = build_table(table_lines)
        if tbl is not None:
            story.append(Spacer(1, 1.5 * mm))
            story.append(tbl)
            story.append(Spacer(1, 3 * mm))
        table_lines.clear()

for raw in source.splitlines():
    line = raw.rstrip()
    if line.startswith('```'):
        flush_table()
        if in_code:
            story.append(Preformatted('\n'.join(code), styles['CodeBP'], maxLineLength=95))
            code = []
        in_code = not in_code
        continue
    if in_code:
        code.append(line)
        continue
    if line.startswith('|') and line.endswith('|'):
        table_lines.append(line)
        continue
    flush_table()
    if not line:
        continue
    elif line.startswith('# '):
        story.append(Paragraph(inline(line[2:]), styles['TitleBP']))
        story.append(Spacer(1, 3 * mm))
    elif line.startswith('## '):
        story.append(Paragraph(inline(line[3:]), styles['H2BP']))
    else:
        story.append(KeepTogether([Paragraph(inline(line), styles['BodyBP'])]))

flush_table()

def footer(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor('#B4C4CD'))
    canvas.line(18 * mm, 17 * mm, 192 * mm, 17 * mm)
    canvas.setFont('Helvetica', 8)
    canvas.setFillColor(colors.HexColor('#526A78'))
    canvas.drawString(18 * mm, 12 * mm, 'BerangkatPas - dokumentasi backend')
    canvas.drawRightString(192 * mm, 12 * mm, str(doc.page))
    canvas.restoreState()

doc = SimpleDocTemplate(str(ROOT / 'README.pdf'), pagesize=A4, leftMargin=17*mm, rightMargin=17*mm,
                        topMargin=16*mm, bottomMargin=20*mm, title='BerangkatPas Backend README',
                        author='Kelompok BerangkatPas')
doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(ROOT / 'README.pdf')
