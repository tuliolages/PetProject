# CLAUDE.md

Prontuário veterinário + ficha do pet, open source, construído sobre FHIR R4. **Fase atual: discovery + spike.** Ainda não há código de produto.

## Onde está o quê
- `docs/discovery.md`: documento principal (problema, proposta de valor, modelo FHIR, proveniência, auth, perguntas em aberto, plano por fases).
- `docs/adr/`: decisões. 0001 = Medplum como plataforma FHIR (aceito, com resultado do spike). 0002 = prontuário separado da gestão de clínica (aceito, visão de suíte modular).
- `docs/catalogo-cuidados-preventivos.md`: vacinas, testes e antiparasitários por espécie (rascunho, **precisa de revisão por veterinário**).
- `docs/importacao-planilha.md`: mapeamento da planilha atual do tutor → FHIR. `fixtures/planilha-exemplo.csv` é sintético.
- `docs/canais-de-dados.md`: formas de entrada e saída (foto da carteirinha, e-mail por pet, QR/SMART Health Links, plaquinha na coleira, microchip, SinPatinhas).
- `docs/limites-do-sistema.md`: o que é núcleo e o que é PMS, fluxo de exames, pesquisa sobre laboratórios no BR.
- `spike/medplum/`: Medplum 5.2.17 local (Docker) + script que verifica os critérios do ADR 0001. O README tem resultados, achados e próximos passos.

## Convenções
- Documentação em **português**. Marcar com **[verificar]** o que não foi confirmado em fonte primária.
- Decisões novas viram ADR em `docs/adr/` (status: Proposto → Aceito).
- Só **dados sintéticos** em `fixtures/` e nos scripts. Logs mostram só IDs e resultados, nunca conteúdo clínico nem dados do tutor.
- Remoção de dado clínico = `status: entered-in-error` (reversível), nunca hard delete. Scripts de migração e importação têm **dry-run** e são idempotentes.
- Links externos: conferir o domínio. Buscas às vezes retornam espelhos de terceiros (ex.: `*.cloudns.ch`) no lugar de `github.com`.

## Regras aprendidas no spike (são requisitos)
1. Todo `ProjectMembership` tem uma **política-base** (só o próprio perfil). Membership sem política = **acesso irrestrito** ao projeto. Revogar = voltar para a política-base.
2. `AccessPolicy` de recursos clínicos **sem a interação `delete`** (`writeConstraint` não cobre delete).
3. Origem do dado em `meta.tag` (`owner-reported` / `clinician`) **imposta por `writeConstraint`** no servidor. Tutor nunca grava `Immunization.primarySource=true`.
4. `RelatedPerson.patient` é 1..1 no R4: o modelo de tutor com vários pets **ainda não foi decidido**.

## Rodar o spike
```bash
cd spike/medplum && docker compose up -d && npm ci && npm run spike
```
- O Medplum limita a autenticação a ~5 por minuto: espere ~1 minuto entre execuções seguidas.
- Credenciais geradas ficam em `.spike-state.json` (gitignored). As senhas do compose são padrão de dev e só servem localmente.

## Próximos passos
1. Bot/Subscription: `Consent` do tutor → atualiza o acesso do vet (fecha os critérios 3/6 do ADR 0001).
2. Gerar `AuditEvent` (config ou Bot) e `Provenance` na verificação pelo vet (critério 5).
3. Decidir o modelo de tutor com vários pets (vira ADR 0003).
4. Perfil `Patient` animal em FSH/SUSHI (início do IG do projeto).
5. Abrir issue/PR no `kill-the-clipboard`: o README de `SHLManifestBuilder.fromDBAttrs` omite o parâmetro `shl` (ver spike, achado D).

## Em aberto (decisão humana)
Licença (proposta: AGPL-3.0 para código, CC0/CC-BY para IG e docs), nome do projeto, perguntas de compliance/jurídico em `docs/discovery.md` §10.
