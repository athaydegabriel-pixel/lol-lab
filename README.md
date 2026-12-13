# LoL Lab — Laboratório de Dano

Site estático para estudar dano no League of Legends, **patch a patch**:

- **Counter**: escolha os dois campeões, nível, ranks das habilidades, 6 itens, árvore de runas e fragmentos de cada lado. A barra com os campeões e os ícones das habilidades fica presa no topo ao rolar; passar o mouse numa habilidade mostra a evolução rank a rank.
- **Interações especiais**: espírito da Illaoi (E: golpes no espírito ecoam como dano verdadeiro), possessão do Viego (ataques, Q/W/E, atributos e itens do possuído, com a cura da passiva), R usurpada do Sylas e Reino da Morte do Mordekaiser (rouba 10% dos atributos).
- **Atualizações**: todos os patches desde o 11.8; escolha um e veja o que mudou em relação ao anterior (atributos dos campeões, itens, runas e, por campeão, valores internos das habilidades), com link para as notas oficiais.
- **Rota e feitiços**: a rota define o nível máximo (Topo chega ao 20 a partir do patch 16.1, pela missão de rota) e o 7º espaço de item do Atirador. Barreira, Curar, Incendiar e Exaustão entram no cenário com os valores do arquivo do jogo de cada patch.
- **Curas**: Roubo de Vida (ataques), Vampirismo Universal, Conquistador, Gosto de Sangue, curas de passivas cadastradas (Illaoi, Darius) e o feitiço Curar, com Feridas Dolorosas (Incendiar e itens corta-cura) e limite na vida máxima.
- **Estados e defesa**: liga/desliga efeitos como a W da Leona (armadura, RM e redução fixa por golpe), escudos de itens e runas, ou ajustes manuais.
- **Cenário**: monte uma sequência de golpes dos dois lados (ex.: Illaoi usa W na Leona com W ativa, ataca, e o Tentáculo bate em seguida). Cada linha mostra o próprio resultado; clique nas imagens para trocar ação, alvo, crítico e tipo de dano, e abra "como chegou nesse número" para ver resistência efetiva, reduções e escudo.
- **Visão geral**: todas as habilidades, itens e runas de cada lado contra o outro, separados por fonte (habilidade, item, runa) e tipo (físico, mágico, verdadeiro).
- **Enciclopédia**: todos os campeões (habilidades, valores por rank, dados internos), itens e runas do patch escolhido.

## De onde vêm os números

| Fonte | O que traz |
|---|---|
| [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) (Riot, oficial) | Textos em português, lista de campeões/itens/runas, atributos dos itens |
| [CommunityDragon](https://www.communitydragon.org/) (extraído do jogo) | Fórmulas das habilidades, passivas de itens e runas, atributos base dos campeões |

O seletor de patch troca as duas fontes ao mesmo tempo. Nada é digitado à mão: ao sair um patch novo, o site passa a usá-lo sozinho.

Valores marcados como **estimado** dependem de algo que o painel não simula sozinho (acúmulos, condições, tipo de dano deduzido). Passe o mouse sobre o selo para ver o motivo.

## Cadastro de fórmulas por patch (`formulas/`)

Os números vêm do patch escolhido, mas é preciso dizer **qual** fórmula é dano, de que tipo e quando acontece (ex.: "o ao acertar da Espada do Rei Destruído é físico e usa a vida atual do alvo").

- `formulas/index.json` lista os arquivos e a faixa de patches de cada um (`from` / `to`).
- `formulas/base.json` vale para todos os patches.
- Arquivos específicos sobrescrevem o anterior. Exemplo real: a Illaoi mudou de lugar a fórmula do Tentáculo no 15.15 e renomeou a da W no 15.18 e no 15.22. Por isso existem `illaoi-ate-15.14.json`, `illaoi-15.15-a-15.17.json` e `illaoi-15.18-a-15.21.json`.

Para registrar uma mudança nova: crie um arquivo, adicione no `index.json` com `from`/`to` e publique.

## Rodar no computador

Qualquer servidor estático serve, por exemplo:

```powershell
python -m http.server 8000
```

Depois abra http://localhost:8000.

## Limites conhecidos

- Controles de grupo, curas, tempo entre golpes e mecânicas muito específicas não são simulados automaticamente. Use os ajustes manuais ou cadastre o caso em `formulas/`.
- O seletor começa no patch 11.8. Antes disso, os textos oficiais e as fórmulas do CommunityDragon não se correspondem.
- Projeto não oficial, sem vínculo com a Riot Games.
