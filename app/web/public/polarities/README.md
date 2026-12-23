# Ícones de polaridade

A DE não publica os ícones de polaridade no PublicExport. Por isso o site usa
desenhos próprios (`src/components/Icons.tsx`).

Para usar os ícones oficiais do jogo, coloque aqui um SVG ou PNG por polaridade,
com estes nomes:

    madurai.svg  vazarin.svg  naramon.svg  zenurik.svg
    unairu.svg   penjaga.svg  umbra.svg

e ligue `OFFICIAL_POLARITY_ICONS` em `src/components/Icons.tsx`. Os arquivos
precisam ser monocromáticos: o site os pinta com a cor do contexto via `mask`.
