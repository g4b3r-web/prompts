# Instruções para agentes — Promptly

Estas regras se aplicam a qualquer agente de programação que trabalhe neste repositório.

## Regra obrigatória: sempre fazer commit

Ao concluir cada solicitação que altere arquivos, crie um commit Git antes de encerrar a tarefa. Não deixe alterações da tarefa apenas no working tree.

Fluxo obrigatório:
1. Verifique `git status` e leia as instruções aplicáveis antes de editar.
2. Implemente a solicitação e preserve alterações preexistentes que não façam parte dela.
3. Execute as verificações adequadas ao que foi alterado. Para JavaScript, rode pelo menos `node --check` nos arquivos modificados; use também `git diff --check`.
4. Revise `git diff` e confirme que somente mudanças relacionadas à tarefa serão incluídas.
5. Faça `git add` dos arquivos da tarefa e crie um commit com mensagem curta e descritiva.
6. Verifique `git status --short --branch` e `git log -1 --oneline` para confirmar o commit e identificar alterações restantes.
7. Informe no resumo final o hash curto e a mensagem do commit.

Não finalize uma tarefa de alteração de código sem tentar criar o commit. Se a criação do commit for bloqueada por erro técnico (por exemplo, identidade Git ausente, conflito ou hook), informe claramente o erro e o que falta para concluir. Nunca diga que houve commit sem confirmar o sucesso.

## Push

Fazer commit não significa fazer push. Só envie para o remoto quando o usuário pedir explicitamente. Nunca use force-push sem autorização explícita.

## Cuidados com o projeto

- Preserve o funcionamento offline e a arquitetura sem backend.
- Não adicione dependências externas sem necessidade e sem explicar o impacto.
- Mantenha a interface em português do Brasil e responsiva.
- Preserve os dados locais existentes. Ações destrutivas precisam de confirmação clara.
- Não inclua segredos, credenciais, tokens ou dados pessoais em commits.
- Atualize o Service Worker/cache quando adicionar ou renomear recursos da interface.
- Atualize o README quando houver mudança relevante de uso ou comportamento.
