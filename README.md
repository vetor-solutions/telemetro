# Telêmetro da Janela

Web app para iPhone que estima a distância até o que você vê. Você mira com a câmera, e a linha de visada aparece no mapa de satélite. Ache o objeto ao longo da linha e toque nele: a distância aparece em cima, com a faixa de erro.

**Abrir:** https://vetor-solutions.github.io/telemetro/

## Instalar no iPhone
1. Abra o link acima no **Safari**.
2. Toque em Compartilhar › **Adicionar à Tela de Início**.
3. Abra pelo ícone e toque em **Começar**. Permita câmera, localização e movimento.

## Primeira vez na janela
1. **Minha posição:** aproxime o mapa e toque exatamente onde fica a sua janela. O GPS dentro de casa erra de 10 a 50 m; a posição marcada à mão fica em uns 3 m.
2. **Calibrar:** mire num ponto que você reconheça (torre, igreja, quina de prédio), toque em "Marcar mira" e depois toque esse ponto no mapa. Isso corrige a bússola. Sem calibrar, ela pode errar 20° ou mais.

Para medir, mire, toque em **Travar mira** e procure o objeto ao longo da linha. A faixa clara mostra onde ele provavelmente está.

## Precisão
- A distância vem do mapa. Tocando no ponto certo e com o mapa bem aproximado, o erro é de poucos metros.
- A bússola só dá a direção. Calibrada, o erro é de uns ±4° (cerca de 100 m para cada lado a 1,5 km). Ela piora perto de metal e concreto armado.

## Etapas
- [x] 1. MVP: câmera, linha de visada no mapa, marcas de distância, toque para medir, calibração da bússola, posição fixa.
- [ ] 2. Medida pela inclinação (altura dos olhos), com faixa de erro.
- [ ] 3. Medida pelo tamanho conhecido (foto congelada, linhas ajustáveis).
- [ ] 4. Histórico com foto e perfis de altura.

## Para desenvolver
- Testes das fórmulas: `node --test test/`
- Rodar local: `python -m http.server 8791` e abrir http://localhost:8791. Sem bússola, as setas do teclado giram a mira.
- Ícones e miniatura: `python gerar_imagens.py`
