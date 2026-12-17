# Telêmetro da Janela

Web app para iPhone que estima a distância até o que você vê. Você aponta a câmera, arrasta a régua até o marcador ficar em cima do objeto no mapa de satélite e lê a distância.

**Abrir:** https://vetorsolutions.dev.br/telemetro/ (publicado em `public/telemetro/` do site da Vetor; o endereço antigo do GitHub redireciona para lá)

## Instalar no iPhone
1. Abra o link no **Safari**.
2. Toque em Compartilhar › **Adicionar à Tela de Início**.
3. Abra pelo ícone, toque em **Começar** e permita câmera, localização e movimento.

## Usar
1. **Aponte** o centro da câmera para o objeto. O ideal é usar um tripé.
2. **Arraste a régua** embaixo até o marcador verde ficar em cima do objeto no mapa. Arrastando devagar, ela anda de metro em metro.
3. Se a linha passar ao lado do objeto, toque em **↺ / ↻**. Cada toque gira a linha meio grau, e o app guarda esse ajuste para o mesmo lugar.
4. O **botão branco** tira uma foto da medida 2 segundos depois do toque, para o tremor do toque não entrar na foto. A foto junta a imagem da câmera, a distância, o rumo, a data, as coordenadas e o mapa. Depois é só tocar em **Salvar** e escolher "Salvar imagem".

## Precisão
- **Posição:** vem do GPS. Com o celular parado, o app faz a média das leituras. O "±" mostra a precisão do GPS.
- **Direção:** a bússola do iPhone aponta para o norte magnético. O app corrige para o norte verdadeiro com o modelo WMM-2025 (em Três Corações a diferença é de −22,6°). O ↺ ↻ cuida do erro que sobra.
- **O que o app não confere:** se você escolheu o objeto certo no mapa.

## Versões
- v1 (commit `76c15a7` no histórico do git): tela com Travar, Calibrar e Minha posição, e medida tocando no mapa.
- v2: régua no lugar do toque, GPS automático com média, correção da declinação, giro fino da linha, botão de foto com temporizador.

## Para desenvolver
- Testes: `node --test test/`
- Rodar local: `python -m http.server 8791` e abrir http://localhost:8791/?sim=1. O `sim` simula o GPS; as setas do teclado giram a bússola.
- Declinação: `npx esbuild src/declinacao.src.js --bundle --format=esm --minify --outfile=declinacao.js`
