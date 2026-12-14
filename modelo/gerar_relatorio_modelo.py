# -*- coding: utf-8 -*-
"""Gera js/relatorio-modelo.js: as partes FIXAS (estilos, tema, logo, desenho de comentário) do modelo
padrão de simulação do escritório, embutidas como texto, para o gerador de Excel (js/relatorio-xlsx.js).

Uso:  python modelo/gerar_relatorio_modelo.py "<modelo.xlsx>"
O modelo é só LIDO (fica onde está). Nenhum dado de cliente entra no arquivo gerado: só estilos, tema, logo da
Chagas e um desenho vazio de comentário. Ao final o script confere isso comparando com os textos do modelo.
"""
import sys, re, json, zipfile, base64, html, os

MODELO = sys.argv[1]   # caminho do modelo preenchido (informar na linha de comando; fica fora do projeto)
BRANCO = sys.argv[2] if len(sys.argv) > 2 else MODELO
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js', 'relatorio-modelo.js')

z = zipfile.ZipFile(MODELO)
estilos = z.read('xl/styles.xml').decode('utf8')
tema = z.read('xl/theme/theme1.xml').decode('utf8')
logo = z.read('xl/media/image1.png')
vml = z.read('xl/drawings/vmlDrawing1.vml').decode('utf8')

# estilos extras (índices 49, 50, 51), além dos 49 do modelo (0..48)
m = re.search(r'<cellXfs count="(\d+)">', estilos)
n = int(m.group(1))
assert n == 49, n
extras = (
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
    '<xf numFmtId="20" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'
    '<xf numFmtId="0" fontId="8" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
)
estilos = estilos.replace('<cellXfs count="49">', '<cellXfs count="52">', 1)
i = estilos.index('</cellXfs>')
estilos = estilos[:i] + extras + estilos[i:]

# divisor sem a vírgula solta ('220,'): formato 0.## vira Geral
estilos = estilos.replace('formatCode="0.##"', 'formatCode="General"')

# comentário do desenho VML: sem texto (o texto vai em comments.xml, gerado pelo código)
saida = (
    '/* GERADO por modelo/gerar_relatorio_modelo.py — não editar à mão.\n'
    '   Partes fixas do modelo padrão de simulação 5x2 (estilos, tema, logo Chagas, desenho de comentário).\n'
    '   Carregado por <script> dinâmico só na hora de exportar. Sem dados de cliente. */\n'
    '(function () {\n  \'use strict\';\n  var E = window.Escala = window.Escala || {};\n'
    '  E.relatorioModelo = {\n'
    '    estilos: ' + json.dumps(estilos, ensure_ascii=False) + ',\n'
    '    tema: ' + json.dumps(tema, ensure_ascii=False) + ',\n'
    '    vml: ' + json.dumps(vml, ensure_ascii=False) + ',\n'
    '    logo: "' + base64.b64encode(logo).decode() + '"\n'
    '  };\n})();\n'
)
open(SAIDA, 'w', encoding='utf8', newline='\n').write(saida)

# conferência de privacidade: nada que só exista no modelo preenchido pode estar na saída
def sst(path):
    zz = zipfile.ZipFile(path)
    x = zz.read('xl/sharedStrings.xml').decode('utf8')
    return set(html.unescape(re.sub(r'<[^>]+>', '', s)).strip() for s in re.findall(r'<si>(.*?)</si>', x, re.S))
sens = sst(MODELO)
try:
    sens = sens - sst(BRANCO)
except Exception:
    pass
ruins = [s for s in sens if len(s) >= 4 and s in saida]
print('arquivo:', os.path.normpath(SAIDA), len(saida), 'bytes; textos exclusivos do modelo preenchido:', len(sens), '; encontrados na saída:', ruins)
assert not ruins, 'DADOS DE CLIENTE NA SAÍDA'
