"""Deterministic, offline A4 document composition. Model text is never executable.

Visual profiles derive from the inspected teaching HTML styles (see DESIGN.md).
Only ReportLab's built-in fonts and local drawing primitives are used.
"""
from io import BytesIO
from xml.sax.saxutils import escape
import re
import unicodedata

STYLES = {
    "educativo": ("#2F5D8A", "#16202C", "#EEF4FA", "#DDE3EA", 25, 10.4, 16, 18, 16),
    "tecnico": ("#B4552D", "#1D1A17", "#FBF5F0", "#E3D8D0", 21, 10.2, 15, 16, 18),
    "ejecutivo": ("#036B96", "#0F172A", "#EAF5FA", "#CBD5E1", 24, 10.4, 16, 18, 16),
}
MAX_CONTENT = 16000

def clean(value):
    if type(value) is not str:
        raise ValueError("Se requiere texto")
    value = unicodedata.normalize("NFC", value).replace("\r\n", "\n").replace("\r", "\n")
    value = value.replace("→", " > ").replace("✓", "[x]").replace("−", "-").replace("\t", "    ")
    if any(ord(c) < 32 and c != "\n" for c in value):
        raise ValueError("Caracteres de control no permitidos")
    try:
        value.encode("cp1252")
    except UnicodeEncodeError as exc:
        raise ValueError("El PDF v1 admite español y caracteres WinAnsi, no emojis ni otros alfabetos") from exc
    return value

def validate_spec(title, style, content):
    if style not in STYLES:
        raise ValueError("Estilo PDF inválido")
    title, content = clean(title), clean(content)
    if not 1 <= len(title.strip()) <= 140 or "\n" in title:
        raise ValueError("Título inválido")
    if not 1 <= len(content.strip()) <= MAX_CONTENT or len(content.splitlines()) > 280:
        raise ValueError("Contenido PDF vacío o demasiado extenso")
    return title.strip(), content

def blocks(content):
    """Compact, line-oriented markup with literal escaping at render time."""
    lines = content.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        i += 1
        if not line:
            continue
        if line.startswith("~~~") or line.startswith(chr(96)*3):
            fence = line[:3]
            body = []
            while i < len(lines) and not lines[i].strip().startswith(fence):
                body.append(lines[i]); i += 1
            if i == len(lines):
                raise ValueError("Bloque de código sin cerrar")
            i += 1
            yield "code", "\n".join(body)
        elif line.startswith("|") and line.endswith("|"):
            rows = [line]
            while i < len(lines) and lines[i].strip().startswith("|") and lines[i].strip().endswith("|"):
                rows.append(lines[i].strip()); i += 1
            cells = [[x.strip() for x in row[1:-1].split("|")] for row in rows]
            cells = [row for row in cells if not all(re.fullmatch(r":?-{2,}:?", c) for c in row)]
            if (not cells or not 2 <= len(cells[0]) <= 5 or len(cells) > 35
                or any(len(row) != len(cells[0]) for row in cells)
                or any(len(c) > 400 for row in cells for c in row)):
                raise ValueError("Tabla inválida: 2–5 columnas, hasta 35 filas, celdas de hasta 400 caracteres")
            yield "table", cells
        elif line.startswith("## "):
            yield "subheading", line[3:]
        elif line.startswith("# "):
            yield "heading", line[2:]
        elif line.startswith("!"):
            tag, sep, value = line[1:].partition(" ")
            if sep and tag in {"key", "tip", "warn", "flow", "metric"}:
                if len(value) > 500:
                    raise ValueError("Bloque especial demasiado largo")
                yield tag, value
            else:
                yield "paragraph", line
        elif line.startswith(("- [ ] ", "- [x] ", "- ")):
            if line.startswith(("- [ ] ", "- [x] ")):
                yield "check", line[2:]
            else:
                yield "bullet", line[2:]
        else:
            yield "paragraph", line

def render_pdf(title, style, content):
    title, content = validate_spec(title, style, content)
    # Lazy dependency: the original Agent and security tests still work without ReportLab.
    try:
        from reportlab.lib import colors
        from reportlab.lib.enums import TA_CENTER
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle
        from reportlab.lib.units import mm
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether
    except ImportError as exc:
        raise RuntimeError("Instala ReportLab manualmente: py -m pip install reportlab") from exc

    accent, ink, pale, border, title_size, body_size, margin, top, bottom = STYLES[style]
    c = colors.HexColor
    width = A4[0] - 2 * margin * mm
    out = BytesIO()
    doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=margin*mm, rightMargin=margin*mm,
                            topMargin=top*mm, bottomMargin=bottom*mm,
                            title=title, author="Duodecim Nano Agent")
    # The default frame has 6pt padding on each side.
    width -= 12
    def ps(name, **kw):
        attrs = dict(fontName="Helvetica", fontSize=body_size, leading=body_size*1.48,
                     textColor=c(ink), spaceAfter=6, splitLongWords=1)
        attrs.update(kw)
        return ParagraphStyle(name, **attrs)
    normal = ps("body")
    header = ps("title", fontName="Helvetica-Bold", fontSize=title_size, leading=title_size*1.16, spaceAfter=8)
    kicker = ps("kicker", fontName="Helvetica-Bold", fontSize=8.6, leading=12, textColor=c(accent), spaceAfter=4)
    h2 = ps("h2", fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=c(accent), spaceBefore=12, spaceAfter=4, keepWithNext=True)
    h3 = ps("h3", fontName="Helvetica-Bold", fontSize=10.8, leading=15, textColor=c(ink), spaceBefore=7, keepWithNext=True)
    small = ps("small", fontSize=9.2, leading=12.5, spaceAfter=0)
    th = ps("th", fontName="Helvetica-Bold", fontSize=9.2, leading=12.5, textColor=colors.white, spaceAfter=0)
    mono = ps("mono", fontName="Courier", fontSize=8.3, leading=12, spaceAfter=0, wordWrap="CJK")
    centered = ps("node", fontName="Helvetica-Bold", fontSize=9.2, leading=13, alignment=TA_CENTER, spaceAfter=0)
    def p(value, st=normal):
        # Never pass model HTML, links or reportlab markup to Paragraph.
        return Paragraph(escape(value).replace("\n", "<br/>"), st)
    def rule():
        t = Table([[""]], colWidths=[width], rowHeights=[2])
        t.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),c(accent)),("TOPPADDING",(0,0),(-1,-1),0),("BOTTOMPADDING",(0,0),(-1,-1),0)]))
        return t
    def card(label, value, color, background):
        label_style = ps("label", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=c(color), spaceAfter=4)
        table = Table([[[p(label, label_style), p(value, small)]]], colWidths=[width])
        table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),c(background)),
                                   ("LINEBEFORE",(0,0),(0,0),3,c(color)),
                                   ("BOX",(0,0),(-1,-1),.35,c(border)),
                                   ("LEFTPADDING",(0,0),(-1,-1),12),
                                   ("RIGHTPADDING",(0,0),(-1,-1),12),
                                   ("TOPPADDING",(0,0),(-1,-1),9),
                                   ("BOTTOMPADDING",(0,0),(-1,-1),9)]))
        return KeepTogether([table, Spacer(1,8)])
    story = [p({"educativo":"MATERIAL DE ESTUDIO","tecnico":"DOCUMENTACION TECNICA","ejecutivo":"INFORME EJECUTIVO"}[style], kicker), p(title, header), rule(), Spacer(1,11)]
    section = 0
    for kind, value in blocks(content):
        if kind == "heading":
            section += 1
            story.append(p(f"{section:02d}  {value}", h2))
        elif kind == "subheading":
            story.append(p(value, h3))
        elif kind in {"key","tip","warn","metric"}:
            label, fg, bg = {"key":("CONCEPTO CLAVE",accent,pale),
                             "tip":("RECOMENDACION","#246B48","#EDF7F1"),
                             "warn":("ATENCION","#9A5B10","#FDF4E7"),
                             "metric":("INDICADOR",accent,pale)}[kind]
            story.append(card(label, value, fg, bg))
        elif kind == "flow":
            nodes = [s.strip() for s in value.split(">")]
            if not 2 <= len(nodes) <= 5 or any(not n or len(n)>85 for n in nodes):
                raise ValueError("Flujo inválido: 2–5 nodos separados por >")
            node_w = (width - (len(nodes)-1)*18)/len(nodes)
            cells, widths = [], []
            for n, node in enumerate(nodes):
                if n:
                    cells.append(p(">", centered)); widths.append(18)
                cells.append(p(node, centered)); widths.append(node_w)
            flow = Table([cells], colWidths=widths)
            commands = [("VALIGN",(0,0),(-1,-1),"MIDDLE"),("TOPPADDING",(0,0),(-1,-1),9),("BOTTOMPADDING",(0,0),(-1,-1),9)]
            for idx in range(0,len(cells),2):
                commands += [("BACKGROUND",(idx,0),(idx,0),c(pale)),("BOX",(idx,0),(idx,0),.6,c(accent))]
            flow.setStyle(TableStyle(commands))
            story.append(KeepTogether([flow,Spacer(1,8)]))
        elif kind == "table":
            data = [[p(cell, th if row_i == 0 else small) for cell in row] for row_i,row in enumerate(value)]
            table = Table(data, colWidths=[width/len(data[0])]*len(data[0]), repeatRows=1, hAlign="LEFT", splitByRow=1)
            table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),c(accent)),
                                       ("ROWBACKGROUNDS",(0,1),(-1,-1),[colors.white,c(pale)]),
                                       ("LINEBELOW",(0,0),(-1,-1),.45,c(border)),
                                       ("VALIGN",(0,0),(-1,-1),"TOP"),
                                       ("LEFTPADDING",(0,0),(-1,-1),6),
                                       ("RIGHTPADDING",(0,0),(-1,-1),6),
                                       ("TOPPADDING",(0,0),(-1,-1),5),
                                       ("BOTTOMPADDING",(0,0),(-1,-1),5)]))
            story.extend([table,Spacer(1,9)])
        elif kind == "code":
            # Split into individual lines; long blocks may continue on following pages.
            for line in value.split("\n"):
                # Preserve indentation with trusted entities, after escaping input.
                safe = escape(line).replace(" ", "&#160;") or "&#160;"
                code_style = ps("code-line", fontName="Courier", fontSize=8.3, leading=12,
                                backColor=c("#F3F5F7"), borderPadding=(2,6,2,6), spaceAfter=0, wordWrap="CJK")
                story.append(Paragraph(safe, code_style))
            story.append(Spacer(1,8))
        elif kind == "bullet":
            story.append(p("•  "+value))
        else:
            story.append(p(value))
    def footer(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(c(border))
        canvas.line(margin*mm, 12*mm, A4[0]-margin*mm, 12*mm)
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(c("#657080"))
        canvas.drawString(margin*mm, 8*mm, "Duodecim  /  Documento generado localmente")
        canvas.drawRightString(A4[0]-margin*mm, 8*mm, str(document.page))
        canvas.restoreState()
        if document.page > 30:
            raise ValueError("El documento excede 30 páginas")
    doc.build(story,onFirstPage=footer,onLaterPages=footer)
    data = out.getvalue()
    if not data.startswith(b"%PDF-") or len(data) > 2*1024*1024:
        raise ValueError("PDF inválido o demasiado grande")
    return data
