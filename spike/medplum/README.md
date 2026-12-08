# Spike: Medplum como plataforma FHIR

Verifica os critérios do [ADR 0001](../../docs/adr/0001-medplum-como-plataforma-fhir.md) contra uma instância **local** do Medplum 5.2.17. Usa **somente dados sintéticos**, e os logs mostram só IDs e resultados.

## Rodar

```bash
docker compose up -d          # Medplum server :8103, app :3000 (só em 127.0.0.1)
npm ci
npm run spike                 # critérios 1–8 → stdout + resultado.json
node --experimental-strip-types src/revogacao.ts   # investigação isolada da revogação
```

- Na primeira execução é criado um usuário/projeto de spike, com credenciais aleatórias em `.spike-state.json` (no gitignore).
- O servidor limita tentativas de autenticação (~5 por minuto). Entre execuções seguidas, espere cerca de 1 minuto.
- As senhas do compose (`medplum`) são padrão de desenvolvimento. **Nunca usar fora da máquina local.**

## Resultado (2026-11-18)

| # | Critério | Resultado |
|---|----------|-----------|
| 1 | `Patient` animal (`patient-animal`) | ✅ Extensão aceita. **Pendente:** validação de perfil próprio (depende do IG em FSH) |
| 2 | Tutor (`RelatedPerson`) com login e autoria | ✅ O servidor preenche `meta.author` sozinho. Tutor isolado do pet de outro tutor. Vacina com `primarySource=true` bloqueada para tutor |
| 3 | Acesso do vet por pet + revogação imediata | ✅ Revogação **instantânea com o mesmo token**, *desde que* o membership mantenha uma política-base (ver achado A) |
| 4 | Imutabilidade por autoria no servidor | ✅ O tutor não edita nem apaga registro do vet. O vet não reescreve registro do tutor. Ninguém faz hard delete (ver achado B) |
| 5 | Proveniência / auditoria | 🟡 `meta.author` + `_history` ok. **`AuditEvent` não é gerado por padrão** e `Provenance` explícito não foi testado |
| 6 | Self-hosting completo | 🟡 Tudo rodou em Docker local. **Bots não foram exercitados** (o sync `Consent` → acesso depende deles) |
| 7 | `$everything` com volume | ✅ 300+ recursos em ~25 ms (local, sem carga) |
| 8 | SMART Health Link com bundle de pet (`kill-the-clipboard`) | ✅ Bundle `Patient` + `Immunization` gerado, criptografado, resolvido e com QR (achado D) |

## Achados

**A. Membership sem política = acesso irrestrito (crítico).**
Revogar removendo todas as entradas de `ProjectMembership.access` **dá acesso total ao projeto**, mesmo num login novo. Regra: **todo membership tem sempre uma política-base** (só o próprio perfil), e "revogar" significa voltar para ela. Isso vale um teste automatizado permanente.

**B. `writeConstraint` não cobre `delete`.**
O tutor conseguia apagar uma vacina registrada pelo vet. A correção é usar `AccessPolicy.resource.interaction` sem `delete`. Isso também é o que queremos: "remover" vira `status = entered-in-error`, que é reversível e mantém o histórico.

**C. `RelatedPerson.patient` é 1..1 no R4.**
Um RelatedPerson só aponta para um pet. No spike, o perfil de login do tutor foi ancorado no primeiro pet, e o acesso a outros pets vem da política parametrizada. **Decisão de modelo pendente** para tutor com vários pets: um RelatedPerson por pet ligados por `Person`, ou um RelatedPerson de login + vínculos só na política. Isso afeta autoria e proveniência.

**D. Documentação do `kill-the-clipboard` 1.1.0.**
O exemplo do README chama `SHLManifestBuilder.fromDBAttrs({ attrs, ... })` sem o parâmetro `shl` (payload), que os tipos exigem. Sem ele, o erro é `Cannot read properties of undefined (reading 'url')`. Vale abrir uma issue ou PR no repositório.

**E. Marcação de origem como regra de servidor.**
As tags `owner-reported` / `clinician` em `meta.tag` são **exigidas pelas políticas** (`writeConstraint`), não só pela UI. O tutor não consegue criar registro marcado como do vet.

## Próximos passos do spike
1. Bot/Subscription: `Consent` criado ou revogado pelo tutor → atualiza o membership do vet (critérios 3 e 6).
2. Ligar a geração de `AuditEvent` (config do servidor) ou gerar via Bot. Criar `Provenance` na verificação pelo vet (critério 5).
3. Perfil `Patient` animal em FSH → validação pelo servidor (critério 1).
4. Decidir o modelo de tutor com vários pets (achado C).
