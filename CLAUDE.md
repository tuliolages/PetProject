# CLAUDE.md

Prontuário veterinário + ficha do pet, open source, construído sobre FHIR R4. **Fase atual: Fase 1 (app do tutor).** Já existe um atalho por linha de comando em `infra/medplum/` (importação, peso, resumo em PDF).

## Onde está o quê
- `docs/discovery.md`: documento principal (problema, proposta de valor, modelo FHIR, proveniência, auth, perguntas em aberto, plano por fases).
- `docs/adr/`: decisões. 0001 = Medplum como plataforma FHIR (aceito, com resultado do spike). 0002 = prontuário separado da gestão de clínica (aceito, visão de suíte modular). 0003 = tutor com vários pets (aceito, proposta B).
- `docs/fase-1-app-do-tutor.md`: escopo do MVP do tutor, arquitetura e hospedagem.
- `apps/tutor/`: app web do tutor (PWA). Ver o README de lá.
- `infra/medplum/`: Medplum local com dados reais do tutor (perfil `dev`) ou sintéticos (`PERFIL=teste`). Scripts de setup, importação, peso e resumo em PDF. Ver o README de lá.
- `docs/catalogo-cuidados-preventivos.md`: vacinas, testes e antiparasitários por espécie (rascunho, **precisa de revisão por veterinário**).
- `docs/importacao-planilha.md`: mapeamento da planilha atual do tutor → FHIR. `fixtures/planilha-exemplo.csv` é sintético.
- `docs/canais-de-dados.md`: formas de entrada e saída (foto da carteirinha, e-mail por pet, QR/SMART Health Links, plaquinha na coleira, microchip, SinPatinhas).
- `docs/limites-do-sistema.md`: o que é núcleo e o que é PMS, fluxo de exames, pesquisa sobre laboratórios no BR.
- `spike/medplum/`: Medplum 5.2.17 local (Docker) + script que verifica os critérios do ADR 0001. O README tem resultados, achados e próximos passos.

## Convenções
- Documentação em **português**. **Código em inglês** (nomes, comentários, arquivos). Textos de interface via i18n (`apps/tutor/src/i18n/`, começando por `pt-BR`). Strings que viram dado gravado (URIs, códigos, partes de hash) ficam como estão, mesmo em português. Marcar com **[verificar]** o que não foi confirmado em fonte primária.
- Decisões novas viram ADR em `docs/adr/` (status: Proposto → Aceito).
- Só **dados sintéticos** em `fixtures/` e nos scripts. Logs mostram só IDs e resultados, nunca conteúdo clínico nem dados do tutor.
- **Datas = timestamp completo** (`AAAA-MM-DDTHH:mm:ss-03:00`), mesmo quando partes são desconhecidas: mês/dia faltando → 01, hora → 12:00, e a extensão `date-precision` (`year`/`month`/`day`) no elemento (`_effectiveDateTime`). Sem extensão = exato. Exceção: `Patient.birthDate` é `date` pela spec e continua parcial. Ver `infra/medplum/src/dates.ts`.
- **Próxima dose:** vacina = `ImmunizationRecommendation` (LOINC 30980-7, `supportingImmunization`); antiparasitário = extensão provisória `next-dose-due` no `MedicationStatement`. Ver `infra/medplum/README.md`.
- Remoção de dado clínico = `status: entered-in-error` (reversível), nunca hard delete. Scripts de migração e importação têm **dry-run** e são idempotentes.
- Links externos: conferir o domínio. Buscas às vezes retornam espelhos de terceiros (ex.: `*.cloudns.ch`) no lugar de `github.com`.

## Regras aprendidas no spike (são requisitos)
1. Todo `ProjectMembership` tem uma **política-base** (só o próprio perfil). Membership sem política = **acesso irrestrito** ao projeto. Revogar = voltar para a política-base.
2. `AccessPolicy` de recursos clínicos **sem a interação `delete`** (`writeConstraint` não cobre delete).
3. Origem do dado em `meta.tag` (`owner-reported` / `clinician`) **imposta por `writeConstraint`** no servidor. Tutor nunca grava `Immunization.primarySource=true`.
4. `RelatedPerson.patient` é 1..1 no R4. Tutor com vários pets = um `RelatedPerson` por pet + `Person` ligando todos (ADR 0003, **Aceito**, implementado em `infra/medplum/src/pets.ts`).

## Rodar o spike
```bash
cd spike/medplum && docker compose up -d && npm ci && npm run spike
```
- O Medplum limita a autenticação a ~5 por minuto: espere ~1 minuto entre execuções seguidas.
- Credenciais geradas ficam em `.spike-state.json` (gitignored). As senhas do compose são padrão de dev e só servem localmente.

## Próximos passos
**Foco atual: Fase 1, o app do tutor** ([`docs/fase-1-app-do-tutor.md`](docs/fase-1-app-do-tutor.md)), que o autor vai usar no dia a dia.
1. ✅ `infra/medplum/`: setup idempotente, importação da planilha (dry-run por padrão), registro de peso e resumo em PDF. Ver o README de lá. `PERFIL=teste` = projeto separado com dados sintéticos; o padrão (`dev`) tem **dados reais** do tutor.
2. ✅ `apps/tutor/`: PWA (React + Vite + `@medplum/react-hooks`) com lista, ficha, peso com gráfico. Acesso pelo celular via Tailscale na porta 10000. Próximos: gerar resumo no app, troca de senha, Bot "criar-pet" no lugar do admin em `infra/medplum/src/pets.ts`.
3. Depois da Fase 1: Bot `Consent` → acesso do vet; `AuditEvent`/`Provenance` (critérios 3/5/6 do ADR 0001).
4. Perfil `Patient` animal em FSH/SUSHI (início do IG do projeto).
5. Abrir issue/PR no `kill-the-clipboard`: o README de `SHLManifestBuilder.fromDBAttrs` omite o parâmetro `shl` (ver spike, achado D).

## Em aberto (decisão humana)
Licença (proposta: AGPL-3.0 para código, CC0/CC-BY para IG e docs), nome do projeto, perguntas de compliance/jurídico em `docs/discovery.md` §10.
