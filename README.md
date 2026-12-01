# Mesa Virtual

Tabletop leve para RPG de mesa, direto no navegador (computador, tablet e celular). Não precisa de servidor próprio nem de instalação: é só HTML, CSS e JavaScript.

- **Mesa**: mapas com suas imagens, grade, tokens, régua (linha, círculo, cone, quadrado, retângulo), desenho livre e música do YouTube.
- **Lobby**: sala com código e chave de acesso gerada por você, chamada de voz, chat e dados.
- **Ficha**: cole o texto da ficha e ela vira uma versão interativa, com barras de vida/mana, atributos, perícias e sistema de dados configurável.
- **Campanhas**: tudo fica salvo no navegador e pode ser exportado/importado em `.json`.

## Publicar no GitHub Pages

1. Crie um repositório e envie todos os arquivos desta pasta para a raiz dele.
2. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Em alguns minutos o site fica em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

Funciona do mesmo jeito em Netlify ou Cloudflare Pages. O endereço precisa ser **https**, senão o navegador bloqueia o microfone.

## Como jogar com amigos

1. O mestre abre a campanha, vai em **Lobby** e clica em **Abrir sala**.
2. Envia aos jogadores o endereço do site, o **código da sala** e a **chave de acesso** (o botão "Copiar convite" monta a mensagem).
3. Cada jogador digita código, chave e nome na tela inicial e clica em **Entrar**.
4. O mestre pode gerar uma nova chave a qualquer momento e expulsar jogadores.

O mestre precisa manter a aba aberta durante a sessão, porque ele funciona como o servidor da partida. A conexão é direta entre os navegadores (PeerJS, via servidor público gratuito). Em redes restritivas (alguns 4G, wi-fi de empresa) a conexão e a voz podem falhar.

## Formato da ficha

Cole algo assim na aba **Ficha** (o botão "Inserir modelo de exemplo" traz um pronto):

```
Nome: Thorin Pedra-Férrea
Classe: Guerreiro
PV: 24/30
Mana: 4/8
CA: 16
Força: 16
Destreza: 12

Perícias:
[Físicas]
- Atletismo +5
- Acrobacia +1
[Mentais]
- Percepção +2

Inventário:
- [x] Machado de batalha
- [ ] Poção de cura

Anotações:
Texto livre.
```

| No texto | Vira |
| --- | --- |
| `PV: 24/30` | barra editável com botões −5 −1 +1 +5 |
| `Força: 16` | atributo editável com botão de rolagem |
| `Classe: Guerreiro` | campo de texto |
| `Perícias:` | seção própria de perícias, com filtro, valor editável e rolagem |
| `[Físicas]` (dentro de Perícias) | grupo de perícias |
| `Título:` seguido de `- itens` | lista; `[ ]` e `[x]` viram checkbox |
| `Anotações:` ou `História:` | caixa de texto livre |

### Sistema de dados

Em **Sistema de dados**, no topo da ficha, cada ficha escolhe como os testes funcionam:

- **Dado**: d4, d6, d8, d10, d12, d20, d100 ou qualquer número de faces.
- **Dados por teste**: quantos dados rolar. Dá para usar o valor do atributo/perícia como quantidade (reserva de dados).
- **Regra**: somar tudo + bônus; maior dado (vantagem); menor dado (desvantagem); contar sucessos (dado ≥ alvo); ou rolar abaixo do valor (ex.: d100 contra perícia 60).
- **Bônus de atributo**: modificador `(valor − 10) ÷ 2`, valor direto ou nenhum.

O resultado de cada teste vai para o chat da mesa.

## Arquivos

| Arquivo | Conteúdo |
| --- | --- |
| `index.html` | estrutura das telas |
| `style.css` | visual |
| `app.js` | campanhas, armazenamento e sincronização |
| `tabletop.js` | mesa (canvas, tokens, régua) e música |
| `lobby.js` | sala, voz, chat e dados |
| `sheet.js` | conversor e ficha interativa |
| `boot.js` | inicialização |

## Limites

- Campanhas ficam no armazenamento do navegador. Exporte com frequência; limpar os dados do site apaga tudo.
- Imagens grandes são reduzidas ao salvar (mapas até 2600 px, tokens até 256 px).
- As fichas dos jogadores ficam só no aparelho deles; o mestre não as vê.
- O áudio do YouTube pode exigir um toque do jogador no player para liberar o som.
- Depende de `unpkg.com` (PeerJS) e `youtube.com` (player). Sem internet, só o modo solo funciona.
