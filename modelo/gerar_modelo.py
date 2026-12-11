# -*- coding: utf-8 -*-
"""Gera modelo/modelo-equipe.xlsx só com a biblioteca padrão (zipfile + XML escrito à mão).
Uso: python modelo/gerar_modelo.py"""
import os
import zipfile
from xml.sax.saxutils import escape

AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, 'modelo-equipe.xlsx')
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
CAB = ['Nome', 'Cargo', 'Setor', 'Salário', 'Sexo', 'Nascimento', 'Horário']
LARG = [32, 22, 18, 16, 9, 16, 28]
EXEMPLOS = [
    ('Maria da Silva', 'Vendedora', 'Loja', 1518, 'F', '15/03/1990', '08:00 12:00 14:00 18:00'),
    ('João Pereira', 'Caixa', 'Loja', 1650, 'M', '02/08/1988', '08:00 12:00 14:00 18:00'),
    ('Carlos Santos', 'Estoquista', 'Estoque', 1800, 'M', '20/11/1995', '08:00 12:00 14:00 18:00'),
]
AJUDA = [
    'Como preencher',
    'Só o Nome é obrigatório. Os demais dados ajudam, mas podem ficar em branco.',
    'Uma pessoa por linha, a partir da linha 2. Apague as linhas de exemplo.',
    'Não mude os títulos da linha 1 (Nome, Cargo, Setor, Salário, Sexo, Nascimento, Horário).',
    'Salve o arquivo e solte-o no sistema.',
]


def col(i):
    return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]


def s_cel(ref, texto, estilo):
    return '<c r="%s" s="%d" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, estilo, escape(texto))


def n_cel(ref, valor, estilo):
    return '<c r="%s" s="%d"><v>%s</v></c>' % (ref, estilo, valor)


def sheet1():
    linhas = []
    cels = ''.join(s_cel('%s1' % col(i), t, 1) for i, t in enumerate(CAB))
    linhas.append('<row r="1" ht="26" customHeight="1">%s</row>' % cels)
    for k, ex in enumerate(EXEMPLOS):
        r = k + 2
        c = [s_cel('A%d' % r, ex[0], 2), s_cel('B%d' % r, ex[1], 2), s_cel('C%d' % r, ex[2], 2),
             n_cel('D%d' % r, ex[3], 3), s_cel('E%d' % r, ex[4], 2), s_cel('F%d' % r, ex[5], 7),
             s_cel('G%d' % r, ex[6], 7)]
        linhas.append('<row r="%d">%s</row>' % (r, ''.join(c)))
    estilos_col = {3: 4, 5: 5, 6: 5}  # Salário moeda; Nascimento e Horário texto
    cols = ''.join('<col min="%d" max="%d" width="%d" customWidth="1"%s/>' % (
        i + 1, i + 1, w, (' style="%d"' % estilos_col[i]) if i in estilos_col else '') for i, w in enumerate(LARG))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<worksheet xmlns="%s" xmlns:r="%s">'
            '<dimension ref="A1:G%d"/>'
            '<sheetViews><sheetView workbookViewId="0" tabSelected="1">'
            '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
            '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
            '<sheetFormatPr defaultRowHeight="15"/>'
            '<cols>%s</cols>'
            '<sheetData>%s</sheetData>'
            '<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" '
            'errorTitle="Sexo" error="Use F ou M." sqref="E2:E1000"><formula1>"F,M"</formula1></dataValidation></dataValidations>'
            '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
            '</worksheet>') % (NS, NS_R, len(EXEMPLOS) + 1, cols, ''.join(linhas))


def sheet2():
    linhas = []
    for i, t in enumerate(AJUDA):
        linhas.append('<row r="%d">%s</row>' % (i + 1, s_cel('A%d' % (i + 1), t, 6 if i == 0 else 0)))
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<worksheet xmlns="%s" xmlns:r="%s">'
            '<dimension ref="A1:A%d"/>'
            '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
            '<sheetFormatPr defaultRowHeight="15"/>'
            '<cols><col min="1" max="1" width="95" customWidth="1"/></cols>'
            '<sheetData>%s</sheetData>'
            '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'
            '</worksheet>') % (NS, NS_R, len(AJUDA), ''.join(linhas))


STYLES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
          '<styleSheet xmlns="%s">'
          '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts>'
          '<fonts count="4">'
          '<font><sz val="11"/><name val="Arial"/><family val="2"/></font>'
          '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/><family val="2"/></font>'
          '<font><i/><sz val="11"/><color rgb="FF808080"/><name val="Arial"/><family val="2"/></font>'
          '<font><b/><sz val="12"/><color rgb="FF052460"/><name val="Arial"/><family val="2"/></font>'
          '</fonts>'
          '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
          '<fill><patternFill patternType="solid"><fgColor rgb="FF052460"/><bgColor indexed="64"/></patternFill></fill></fills>'
          '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
          '<cellXfs count="8">'
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
          '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>'
          '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
          '<xf numFmtId="164" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
          '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
          '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
          '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
          '<xf numFmtId="49" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
          '</cellXfs>'
          '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
          '</styleSheet>') % NS

CONTENT_TYPES = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                 '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                 '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                 '<Default Extension="xml" ContentType="application/xml"/>'
                 '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                 '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                 '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                 '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                 '</Types>')
RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>')
WORKBOOK = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<workbook xmlns="%s" xmlns:r="%s">'
            '<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="20000" windowHeight="10000" activeTab="0"/></bookViews>'
            '<sheets><sheet name="Equipe" sheetId="1" r:id="rId1"/><sheet name="Como preencher" sheetId="2" r:id="rId2"/></sheets>'
            '</workbook>') % (NS, NS_R)
WB_RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
           '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
           '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
           '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
           '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
           '</Relationships>')


def main():
    partes = [
        ('[Content_Types].xml', CONTENT_TYPES), ('_rels/.rels', RELS), ('xl/workbook.xml', WORKBOOK),
        ('xl/_rels/workbook.xml.rels', WB_RELS), ('xl/styles.xml', STYLES),
        ('xl/worksheets/sheet1.xml', sheet1()), ('xl/worksheets/sheet2.xml', sheet2()),
    ]
    with zipfile.ZipFile(SAIDA, 'w', zipfile.ZIP_DEFLATED) as z:
        for nome, conteudo in partes:
            z.writestr(nome, conteudo.encode('utf-8'))
    print('gerado', SAIDA)


if __name__ == '__main__':
    main()
