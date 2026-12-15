#!/bin/sh
# Monta a pasta "dist" só com os arquivos do site (o que vai ao ar na hospedagem).
# Ficam de fora: testes, exemplos, documentação interna e scripts geradores.
# Na hospedagem: comando de build = "sh publicar.sh", pasta de saída = "dist".
set -e
rm -rf dist
mkdir -p dist/js dist/modelo
cp index.html _headers dist/
cp -r css vendor assets dist/
for f in js/*.js; do
  case "$f" in js/testes*) ;; *) cp "$f" dist/js/ ;; esac
done
cp modelo/modelo-equipe.xlsx dist/modelo/
echo "dist pronto: $(find dist -type f | wc -l) arquivos"
