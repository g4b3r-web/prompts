# Promptly — organizador local de prompts

Aplicação web estática para organizar projetos e os prompts usados em cada um. Não usa backend, conta ou serviços externos.

## Recursos

- Tela inicial simplificada: mostra somente os nomes dos projetos e ações para adicionar projeto ou salvar o estado.
- Criar, editar e excluir projetos.
- Criar, editar, copiar, favoritar e excluir prompts dentro dos projetos.
- Tags, descrição de uso e busca por título, conteúdo, tags e nome do projeto.
- Persistência automática no navegador via IndexedDB (com fallback para localStorage).
- O botão **Salvar estado** força a gravação local e atualiza a cópia na pasta conectada; sem pasta conectada, baixa um backup JSON.
- Conexão opcional com uma pasta escolhida pelo usuário: a aplicação grava/atualiza nela o arquivo `prompts-workspace.json`.
- Importação e exportação de backup JSON.
- Interface instalável como PWA e cache dos arquivos do app para abrir offline.

## Como executar

Sirva esta pasta por HTTP local. Por exemplo, em um terminal com Python:

```bash
cd /workspace/prompts
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000`.

Para instalar como aplicativo, use a opção "Instalar aplicativo" do navegador (quando disponível). Depois da primeira abertura online/local, os arquivos da interface ficam em cache e o app pode abrir sem internet.

## Armazenamento e pasta selecionada

Os projetos e prompts são salvos no armazenamento do navegador deste perfil/dispositivo. Limpar os dados do site ou trocar de navegador/perfil pode apagar esse armazenamento; use Exportar ou conecte uma pasta para ter uma cópia adicional.

O botão **Conectar uma pasta** usa a File System Access API. Em navegadores compatíveis (principalmente Chrome e Edge), selecione uma pasta e permita gravação. O app cria nela `prompts-workspace.json` e atualiza o arquivo após alterações. O navegador pode pedir nova autorização após algum tempo ou ao reabrir o app.

A seleção direta de pasta não é suportada igualmente em todos os navegadores. Firefox e Safari não implementam `showDirectoryPicker()`: nesses navegadores, o botão **Baixar backup** exporta um JSON. Para escolher a pasta de destino no Firefox, ative **Configurações → Geral → Arquivos e aplicativos → Downloads → Sempre perguntar onde salvar arquivos**. A cada salvamento, escolha o destino no diálogo do navegador; não há atualização automática da pasta no Firefox.

## Agente de manutenção

O agente **Promptly Maintainer** está definido em `.github/agents/promptly-maintainer.agent.md`. As regras gerais para agentes e colaboradores estão em `AGENTS.md`.

Regra do repositório: toda tarefa que alterar arquivos deve terminar com validação e um commit Git. Push só deve ser feito quando solicitado explicitamente.

## Configurações

O menu de configurações reúne preferências gerais, aparência, dados e backup, privacidade e informações do aplicativo. As preferências são salvas automaticamente no armazenamento local. Ao abrir um projeto pela lista inicial ou pela barra lateral, o Promptly registra qual foi o último projeto acessado para poder retomá-lo na próxima abertura.

- Geral: ordenação dos projetos, confirmação de exclusões e opção (ativada por padrão) para reabrir automaticamente o último projeto acessado. A escolha é guardada nas preferências deste navegador e não altera o backup dos projetos.
- Aparência: tema claro/escuro, seis cores de destaque e seletor de cor personalizada, família da fonte (sistema, Arial, Verdana, Georgia ou monoespaçada), tamanho de 12 a 18 px, densidade compacta, cantos dos cartões, espaçamento de leitura, alto contraste e redução de animações.
- Dados e backup: métricas aproximadas de armazenamento, nome do arquivo, backup automático em pasta compatível e ações de importar/exportar/salvar.
- Privacidade: opção de apagar projetos, prompts e preferências locais com confirmação em duas etapas. Arquivos externos baixados ou presentes em pastas não são removidos.
- Sobre: estado da conexão e do cache offline. O atalho `Ctrl/⌘ + ,` abre as configurações.

## Observações

- Não há sincronização automática entre dispositivos: o arquivo JSON é um backup local que pode ser importado em outro navegador/dispositivo.
- Service workers/PWA exigem localhost ou HTTPS. Abrir `index.html` diretamente como arquivo pode permitir o uso básico e o armazenamento local, mas não ativa o cache offline do PWA nem a seleção de pasta.
- O acesso à pasta é sempre iniciado pelo usuário e permanece sujeito às permissões do navegador.