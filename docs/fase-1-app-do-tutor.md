# Fase 1: app do tutor

Objetivo: um sistema **simples que o próprio autor do projeto usa no dia a dia** para cuidar dos pets, substituindo a planilha. Ele também serve para validar o modelo de dados antes de abrir para vets.

## Escopo do MVP

| # | Funcionalidade | Recursos FHIR | Prioridade |
|---|----------------|---------------|------------|
| 1 | Entrar (login) | membership com política-base + `%pet` | obrigatório |
| 2 | Listar meus pets / cadastrar pet | `Patient` + `patient-animal`, `RelatedPerson`, `Person` (ADR 0003) | obrigatório |
| 3 | Ficha do pet: nome, espécie, raça, nascimento (pode ser parcial), sexo, castração, pelagem, microchip, foto | `Patient` | obrigatório |
| 4 | Vacinas: registrar dose (data, vacina do catálogo, observação) e ver o histórico | `Immunization` (`primarySource=false`) | obrigatório |
| 5 | Peso: registrar e ver o gráfico | `Observation` (LOINC 29463-7) | obrigatório |
| 6 | Antiparasitários (vermífugo, antipulgas) com data e duração | `MedicationStatement` | obrigatório |
| 7 | Testes (FIV/FeLV etc.) com resultado | `Observation` / `DiagnosticReport` | obrigatório |
| 8 | **Importar a planilha** (CSV), com dry-run e mapeamento de colunas | ver [importacao-planilha.md](importacao-planilha.md) | obrigatório |
| 9 | "Próximo vencimento" de vacina e antiparasitário | calculado | desejável |
| 10 | **Resumo para o vet** (1 página em PDF: identificação, vacinas, último peso, antiparasitários, testes, alergias/condições, com a origem de cada dado) | `$everything` | **obrigatório (1º caso real)** |
| 10b | Exportar tudo (bundle FHIR) | `$everything` | desejável |
| 11 | Diário de sintomas (1 toque) | `Observation` | depois |
| 12 | Lembretes por iCal | — | depois |

**Fora da Fase 1:** acesso de vet, consentimento, QR/SHL, upload de documentos com extração, cadastro aberto de tutores.

## Arquitetura proposta

```
[ Navegador / celular (PWA) ]
        │  React + Vite + @medplum/react (Mantine)
        │  OAuth do Medplum (login)
        ▼
[ Medplum server ]  ← mesmo do spike (Docker)
        │  AccessPolicies: base + tutor(%pet)
        │  Bot "criar-pet" (ADR 0003, item 6)
        ▼
[ Postgres ]  (dados)   [ armazenamento de binários ] (fotos)
```

- **Frontend:** `apps/tutor/`, uma SPA em React + TypeScript com Vite, usando o `@medplum/react` (componentes e hooks de auth/FHIR). Pensado para celular primeiro, e PWA para "instalar" na tela inicial.
- **Backend:** só o Medplum. Nada de API própria na Fase 1. A lógica que o cliente não pode fazer (criar pet + RelatedPerson + acesso) fica num **Bot**.
- **Catálogo** (vacinas e antiparasitários por espécie): na Fase 1, um `CodeSystem`/`ValueSet` carregado por script. O FSH/IG fica para depois.
- **Importador:** roda no navegador, gera um bundle e mostra o dry-run. Só grava depois que o tutor confirma. O mesmo código serve de CLI para testes com `fixtures/`.
- **Políticas, Bot e catálogo** versionados em `infra/medplum/` e aplicados por um script idempotente (`npm run medplum:setup`), para recriar o ambiente em qualquer máquina.

## Onde roda (para você usar de verdade)
**Respostas (2026-12-09):** o celular é o uso principal, e o primeiro caso real é **levar um resumo do pet para a próxima consulta**. A hospedagem definitiva ainda não foi decidida.

**Enquanto a hospedagem não é decidida:** roda local, e o celular acessa por **rede privada (Tailscale ou similar)**, sem expor nada na internet. Assim o computador e o celular ficam numa rede só deles, com HTTPS. A limitação: o computador precisa estar ligado.
- O **resumo para o vet** também sai como **PDF** gerado pelo app. Fica no celular e funciona offline, sem depender de servidor no consultório.
- A escolha de hospedagem definitiva ganha um ADR próprio depois que o app estiver em uso.

Opções para a hospedagem definitiva:
1. **Só local** (`docker compose` + `npm run dev`): zero custo, mas só funciona nesta máquina.
2. **Servidor próprio** (VPS ou nuvem) com HTTPS: dá para usar do celular. Exige cuidar de backup, atualizações e segurança. Os dados pessoais do tutor estão lá (LGPD).
3. **Medplum hospedado** (app.medplum.com): sem infra para manter, mas os dados ficam num terceiro (nos EUA) e é preciso conferir o plano e os termos [verificar].

## Ordem de construção
1. `infra/medplum/`: setup idempotente (projeto, políticas base/tutor, catálogo, convite do primeiro tutor via script).
2. Spike do ADR 0003: Bot "criar-pet" + `writeConstraint` de autoria.
3. `apps/tutor/`: login → lista de pets → cadastrar pet → ficha.
4. Vacinas, peso, antiparasitários, testes.
5. Importador da planilha (com `fixtures/planilha-exemplo.csv` nos testes).
6. **Resumo para o vet (PDF)**.
7. Acesso pelo celular via rede privada (Tailscale) + PWA.
8. Próximos vencimentos + exportação.

> **Atalho para a consulta:** se a consulta chegar antes do app ficar pronto, os passos 1, 5 e 6 entregam o resumo: importar a planilha e gerar o PDF, mesmo sem as telas de cadastro.

## Perguntas
- Onde rodar para uso real (1, 2 ou 3 acima)?
- Celular é o uso principal? (Isso define se a PWA é prioridade desde o início.)
- Mais alguém da casa vai usar como cotutor? (Já entra no modelo do ADR 0003, mas muda a prioridade do convite.)
