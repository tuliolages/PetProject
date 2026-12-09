# ADR 0003: Modelo de tutor com vários pets

- **Status:** Aceito (2026-12-09)
- **Data:** 2026-12-09

## Contexto
No FHIR R4, `RelatedPerson.patient` é **1..1**: um RelatedPerson descreve a relação de uma pessoa com **um** paciente. A especificação separa os papéis assim: `Practitioner` age por uma organização sobre vários pacientes, e `RelatedPerson` é ligado a um paciente específico. Um tutor tem vários pets, pode dividir a tutela com outras pessoas e pode transferi-la (adoção).

No Medplum, o perfil de login precisa ser `Patient`, `Practitioner` ou `RelatedPerson`. O padrão documentado para "cuidador de vários pacientes" é **um membership com várias entradas de `access`**, cada uma com seu `%patient` e todas usando a mesma política parametrizada ([Access Control Decision Guide](https://www.medplum.com/docs/decision-guides/access-control)). O spike usou exatamente isso e funcionou.

O que sobra resolver é a **semântica**: o perfil de login (e portanto o `meta.author` de tudo que o tutor grava) é um RelatedPerson cujo `patient` é o **primeiro** pet. Um registro do pet B ficaria assinado por "tutor do pet A".

## Opções

| | A. Medplum puro | B. Um RelatedPerson por pet + `Person` (proposta) | C. Tutor como Practitioner |
|---|---|---|---|
| Login | RelatedPerson do 1º pet | RelatedPerson "principal" (do 1º pet) | Practitioner |
| Acesso a vários pets | Entradas de `access` com `%pet` | Igual a A | Igual a A |
| "Quem são os tutores do pet X?" | ❌ Não dá para buscar (só olhando memberships) | ✅ `RelatedPerson?patient=X` | ❌ |
| Autoria clínica por pet | ❌ Sempre o RelatedPerson do 1º pet | ✅ `recorder`/`asserter`/`performer` = RelatedPerson **daquele** pet | ❌ Semântica errada (o tutor não age por uma clínica) |
| Mesma pessoa em vários pets | Implícito | `Person.link` → todos os RelatedPerson do tutor | — |
| Cotutor / transferência | Mexer em memberships | Criar/encerrar RelatedPerson (`active`, `period`) + mexer em memberships | — |
| Complexidade | Baixa | Média | Baixa, mas modelo errado |

## Decisão proposta: B
1. **Um `RelatedPerson` por par (tutor, pet)**, com `relationship` (tutor, cotutor, cuidador), `active` e `period`. A transferência de tutela encerra o `period` do antigo e cria um novo. Nada é apagado.
2. **Um `Person` por ser humano**, com `link` para todos os seus RelatedPerson. É a identidade do tutor no sistema.
3. **Login:** o perfil do membership é o RelatedPerson do primeiro pet (exigência do Medplum). O acesso a cada pet vem de uma entrada de `access` (política parametrizada `%pet`), **sempre junto com a política-base** (regra 1 do CLAUDE.md).
4. **Autoria:**
   - `meta.author` (preenchido pelo servidor) = quem estava logado. É a trilha de auditoria.
   - Campos clínicos de autoria (`Immunization.performer`/`reportOrigin`, `AllergyIntolerance.recorder`/`asserter`, `Observation.performer`) = o RelatedPerson **do pet em questão**.
   - Um `writeConstraint` deve garantir que esse RelatedPerson pertence ao mesmo `Person` do usuário logado [validar no spike: talvez a FHIRPath não alcance isso, e aí um Bot de validação faz o papel].
5. **Cadastro:** o registro aberto do Medplum cria só `Patient`, então não serve para tutor. O cadastro de tutor passa por um **Bot ou endpoint próprio**, que cria Person + RelatedPerson + membership com a política-base. Para uso pessoal na Fase 1, um script de convite resolve.
6. Quando o tutor cadastra um pet novo, o mesmo Bot/endpoint cria o `Patient`, o RelatedPerson dele, o `Person.link` e a entrada de `access`. **O tutor nunca edita o próprio membership.**

## Consequências
- Cadastrar pet e cadastrar tutor deixam de ser um simples POST: precisam de um Bot ou endpoint (já previsto para o fluxo de consentimento).
- Ganha-se consulta natural de tutela, histórico de transferências e autoria correta por pet, o que importa para a proveniência (discovery §6).
- Se o FHIR R6 relaxar `RelatedPerson.patient`, a migração é simples: os RelatedPerson extras podem ser mesclados.

## A validar no spike
- `writeConstraint` conferindo que o `performer`/`recorder` é um RelatedPerson do mesmo `Person`.
- Bot de "criar pet" rodando no Medplum self-hosted (vmcontext), que também fecha o critério 6 do ADR 0001.

## Fontes
- [Medplum: Access Policies](https://www.medplum.com/docs/access/access-policies) · [Access Control Decision Guide](https://www.medplum.com/docs/decision-guides/access-control) · [Open Patient Registration](https://www.medplum.com/docs/user-management/open-patient-registration) · [Invite a user](https://www.medplum.com/docs/app/invite)
- [FHIR R4 RelatedPerson](https://hl7.org/fhir/R4/RelatedPerson.html) · [FHIR R6 ballot RelatedPerson](https://hl7.org/fhir/6.0.0-ballot4/relatedperson.html)
