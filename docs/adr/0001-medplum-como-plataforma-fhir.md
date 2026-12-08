# ADR 0001: Medplum como plataforma FHIR

- **Status:** Aceito como primeira escolha, sujeito ao spike
- **Data:** 2026-11-18

## Contexto
Precisamos de um servidor FHIR R4 com auth (OIDC/SMART), controle de acesso fino, versionamento, `Provenance`/`AuditEvent` e licença open source. As alternativas avaliadas foram Medplum, HAPI FHIR + Keycloak e modelo próprio com fachada FHIR (ver `discovery.md` §3).

## Decisão
Usar **Medplum** (Apache-2.0, TypeScript) como servidor FHIR, auth e base de UI.

## Critérios do spike (se algum falhar, reavaliar com HAPI FHIR + Keycloak)
1. `Patient` com extensão `patient-animal` + perfil próprio validado pelo servidor.
2. `RelatedPerson` (tutor) com login próprio, autorizado a escrever recursos com ele mesmo como autor.
3. `AccessPolicy` que libera o vet **somente** para pets com `Consent` ativo, e revogar o consentimento corta o acesso na hora.
4. O tutor não consegue alterar recursos de autoria do vet. Isso é imposto no servidor, não só na UI.
5. `Provenance` e `AuditEvent` gerados de forma confiável (automático ou via Bot/subscription).
6. Self-hosting completo sem recurso exclusivo da versão hospedada [verificar Bots].
7. Busca do histórico (`$everything` ou equivalente) com desempenho aceitável num pet com centenas de recursos.
8. Gerar um SMART Health Link para um bundle de pet (`Patient` animal + `Immunization`) com `kill-the-clipboard` e abri-lo num leitor.

## Resultado do spike (2026-11-18)
Detalhes em [`spike/medplum/README.md`](../../spike/medplum/README.md). 6 critérios atendidos e 2 parciais (5: AuditEvent/Provenance; 6: Bots não exercitados). **Nenhum critério reprovou**, então o Medplum segue como escolha. Regras que viram requisito:
- Todo `ProjectMembership` tem uma **política-base**. Um membership sem política dá acesso irrestrito.
- Recursos clínicos **sem interação `delete`**. Remoção = `entered-in-error`.
- Origem (`owner-reported` / `clinician`) **imposta por `writeConstraint`** no servidor.
- Pendente: modelo de tutor com vários pets (`RelatedPerson.patient` 1..1).

## Consequências
- Stack em TypeScript (servidor + React).
- A UI pronta do Medplum é feita para humanos, então os componentes de pet são nossos.
- Licença AGPL-3.0 do app é compatível com Apache-2.0.
