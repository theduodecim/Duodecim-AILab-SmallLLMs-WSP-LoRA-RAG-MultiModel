"""Deterministic Markdown and A4 output. All source strings are rendered as data."""
from html import escape
from io import BytesIO
from pathlib import Path
import os
import re

MODE = {'seleccion_local':'Selección de citas con el modelo local',
        'extractivo':'Selección extractiva por reglas',
        'respaldo_explicito':'Selección por reglas tras descartar la salida del modelo'}

def plain(s):
    return re.sub(r'([\\\x60*_{}\[\]()#+.!|~>-])',r'\\\1',escape(s,quote=False))

def markdown(d,labels):
    lines=['# '+plain(d['titulo']),'',MODE[d['traza']['metodo']],'','## Resumen breve','']
    for i,s in zip(d['seleccion'],d['resumen_breve']):
        lines+=['- '+plain(s)+f' [R{i}]']
    decisions=d['secciones']['decisiones']
    review=d['secciones']['revision']
    if decisions:
        lines+=['','## Decisiones registradas en la fuente','']
        lines+=['- '+plain(r['texto'])+' [R'+str(r['id'])+']' for r in decisions]
    if review:lines+=['',f"**Revisar antes de compartir**. Hay {len(review)} entradas marcadas en el registro."]
    lines+=['','## Resumen detallado','']
    for k,name in labels.items():
        rows=d['secciones'][k]
        if not rows:continue
        lines+=['### '+name,'']
        if k=='tareas':
            lines+=['| Responsable | Acción | Fuente |','|---|---|---|']
            for r in rows:
                lines.append(f"| {plain(r['responsable'])} | {plain(r['texto'])} | R{r['id']} |")
        elif k=='codigo':
            lines+=['    '+r['texto'] for r in rows]
        else:
            lines+=['- '+plain(r['texto'])+f" [R{r['id']}]" for r in rows]
        lines+=['']
    lines+=['## Práctica sugerida','','Ejercicio añadido a las notas para estudiar con un asistente.','']
    for p in d['ejercicio']:
        lines+=['### '+p['parte'],'',plain(p['consigna']),'','> '+plain(p['nota']),'']
    lines+=['Las referencias R identifican unidades de la fuente en el archivo JSON.','']
    return '\n'.join(lines)

def render(d,labels):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.pdfgen.canvas import Canvas
    from reportlab.platypus import SimpleDocTemplate,Paragraph,Spacer,PageBreak,Table,TableStyle,KeepTogether
    from pypdf import PdfReader
    import reportlab
    win=Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts'
    bundled=Path(reportlab.__file__).parent/'fonts'
    faces=[('Body','calibri.ttf','Vera.ttf'),('Bold','calibrib.ttf','VeraBd.ttf'),
           ('Display','georgia.ttf','Vera.ttf'),('Mono','consola.ttf','Vera.ttf')]
    for key,filename,backup in faces:
        font=win/filename
        if key not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont(key,str(font if font.exists() else bundled/backup)))
    navy='#102F40';ink='#18384B';teal='#006E66';ice='#E7F5F0';mist='#F2F6F8';muted='#486070'
    W,H=A4
    left=46; w=W-2*left-12
    c=colors.HexColor
    def p(text,face='Body',size=11.5,color=ink,space=5,leading=None,keep=False):
        if any(ord(ch) not in pdfmetrics.getFont(face).face.charToGlyph for ch in text):
            raise ValueError('Glifo ausente para esta fuente. Revisá los caracteres de entrada.')
        style=ParagraphStyle('p',fontName=face,fontSize=size,leading=leading or size*1.24,
                            textColor=c(color),spaceAfter=space,keepWithNext=keep,splitLongWords=True)
        s=escape(text,quote=False)
        if face=='Mono':s=s.replace(' ','&#160;')
        return Paragraph(s,style)
    def table(rows,widths,bg,px=10,py=6,header=False):
        t=Table(rows,colWidths=widths,hAlign='LEFT',repeatRows=1 if header else 0)
        rules=[('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),px),
               ('RIGHTPADDING',(0,0),(-1,-1),px),('TOPPADDING',(0,0),(-1,-1),py),
               ('BOTTOMPADDING',(0,0),(-1,-1),py),
               ('ROWBACKGROUNDS',(0,1 if header else 0),(-1,-1),[c(x) for x in bg])]
        if header:rules.append(('BACKGROUND',(0,0),(-1,0),c(navy)))
        t.setStyle(TableStyle(rules))
        return t
    def page(canvas,document):
        canvas.saveState()
        n=canvas.getPageNumber()
        canvas.setFillColor(c(teal));canvas.rect(0,H-7,W,7,fill=1,stroke=0)
        canvas.setFont('Bold',10);canvas.drawString(52,H-44,'DUODECIM    /    AULA')
        canvas.setFont('Body',10);canvas.setFillColor(c(muted))
        canvas.drawRightString(W-52,H-44,'CUADERNO DE TRABAJO')
        canvas.setStrokeColor(c('#C8D8DB'));canvas.line(52,H-55,W-52,H-55)
        canvas.line(52,48,W-52,48)
        canvas.setFont('Body',9);canvas.drawString(52,31,'Referencia de fuente    '+d['fuente_sha256'][:12])
        canvas.setFont('Bold',10);canvas.drawRightString(W-52,31,f'{n:02d}')
        canvas.restoreState()
    def h2(title):
        return [Spacer(1,6),p(title,'Bold',14,teal,4,keep=True)]
    b=BytesIO()
    doc=SimpleDocTemplate(b,pagesize=A4,leftMargin=left,rightMargin=left,topMargin=65,bottomMargin=54,
            title=d['titulo'],author='Duodecim',subject='Cuaderno de trabajo')
    sec=d['secciones']
    story=[Spacer(1,20),p('01    /    EN SÍNTESIS','Bold',11,teal,16),
           p(d['titulo'],'Display',32 if len(d['titulo'])<56 else 26,navy,22)]
    story+=[table([[p('RESUMEN BREVE','Bold',10,teal,0)]]+[[p(s,'Body',13,ink,0)] for s in d['resumen_breve']],
                  [w],[ice],18,8),Spacer(1,17)]
    if sec['decisiones']:
        story+=h2('Decisiones registradas en la fuente')
        for r in sec['decisiones'][:3]:
            story.append(table([[p('R'+str(r['id']),'Bold',9,teal,0),p(r['texto'],'Body',11,ink,0)]],
                               [37,w-37],['#F0F6F5'],6,5))
        if len(sec['decisiones'])>3:
            story.append(p('El registro detallado contiene la lista completa de decisiones.'))
        story.append(Spacer(1,12))
    if sec['revision']:
        story+=[table([[p('Revisar antes de compartir','Bold',11,navy,0)],
                      [p(f"Hay {len(sec['revision'])} entradas marcadas en el registro. No las uses como hechos confirmados.",'Body',11,ink,0)]],
                     [w],['#FFF4DB'],10,6),Spacer(1,12)]
    counts=[('Conceptos','conceptos'),('Decisiones','decisiones'),('Tareas','tareas')]
    story+=[table([[p(str(len(sec[k])),'Display',22,navy,0) for _,k in counts],
                  [p(label,'Bold',11,muted,0) for label,_ in counts]],[w/3]*3,[mist],16,5),Spacer(1,20)]
    story+=[p('Cómo usar estas notas','Bold',14,teal,7),
            p('Leé el registro, revisá las decisiones y comprobá las tareas asignadas. En la última sección encontrarás un ejercicio para practicar con un asistente.'),
            p('Las referencias R vinculan cada entrada con su línea de origen en el archivo JSON. Las citas conservan lo dicho en la fuente y pueden requerir verificación.'),
            Spacer(1,10),p(MODE[d['traza']['metodo']],'Bold',10,muted,0),PageBreak(),
            p('02    /    REGISTRO','Bold',10,teal,4),p('Resumen detallado','Display',23,navy,7)]
    for k,label in labels.items():
        rows=sec[k]
        if not rows:continue
        story+=h2(label)
        if k=='tareas':
            header=[p(t,'Bold',10,'#FFFFFF',0) for t in ('RESPONSABLE','ACCIÓN','REF.')]
            body=[[p(t['responsable'],'Bold',10.5,ink,0),p(t['texto'],'Body',10.5,ink,0),
                   p('R'+str(t['id']),'Body',9,muted,0)] for t in rows]
            story+=[table([header]+body,[99,w-147,48],[mist,'#FFFFFF'],6,5,True)]
        elif k=='codigo':
            story.append(table([[p(r['texto'],'Mono',10.5,'#FFFFFF',0)] for r in rows],[w],[navy],11,5))
        else:
            for r in rows:
                story.append(table([[p('R'+str(r['id']),'Bold',9,teal,0),p(r['texto'],'Body',11,ink,0)]],
                               [37,w-37],['#FFF4DB' if k=='revision' else '#FFFFFF'],2,2))
    story+=[PageBreak(),p('03    /    PRÁCTICA SUGERIDA','Bold',10,teal,6),
            p('Guía para escribir un prompt','Display',23,navy,10),
            p('Este ejercicio se agrega al material original. Combiná las instrucciones de la columna izquierda y adjuntá las notas que quieras repasar. La columna derecha explica la función de cada parte.'),
            Spacer(1,12)]
    body=[[p('INSTRUCCIÓN PARA EL ASISTENTE','Bold',10,'#FFFFFF',0),p('POR QUÉ SE INCLUYE','Bold',10,'#FFFFFF',0)]]
    for n,item in enumerate(d['ejercicio'],1):
        a=[p(f"{n:02d}   {item['parte']}",'Bold',11,teal,4),p(item['consigna'],'Body',11.5,ink,0)]
        body.append([a,p(item['nota'],'Body',11,muted,0)])
    story+=[table(body,[w*.6,w*.4],[mist,'#FFFFFF'],11,10,True),Spacer(1,15),
            table([[p('Antes de compartir','Bold',12,teal,0)],[p('Cotejá cada nombre, fecha y cantidad con la fuente. Si dos versiones se contradicen, anotá ambas y pedí confirmación.','Body',11,ink,0)]],[w],[ice],12,6)]
    def stable(*args,**kwargs):
        kwargs['invariant']=1
        return Canvas(*args,**kwargs)
    doc.build(story,onFirstPage=page,onLaterPages=page,canvasmaker=stable)
    blob=b.getvalue()
    parsed=PdfReader(BytesIO(blob))
    text=''.join(page.extract_text() or '' for page in parsed.pages)
    def flatten(x):return ''.join(x.split())
    verify=flatten(text)
    for value in [d['titulo'],*d['resumen_breve'],*[r['texto'] for rows in sec.values() for r in rows],
                  *[r['responsable'] for r in sec['tareas']],*[r['consigna'] for r in d['ejercicio']]]:
        if flatten(value) not in verify:raise ValueError('No se pudo comprobar una cita en el PDF')
    return blob
