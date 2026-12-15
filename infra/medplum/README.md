# infra/medplum: ambiente local + ferramentas da Fase 1

Medplum local para **uso real** do tutor, mais os comandos que entregam o resumo para a consulta antes do app existir. Segue o [ADR 0003](../../docs/adr/0003-modelo-tutor-com-varios-pets.md): um `RelatedPerson` por pet, ligados por `Person`.

## Primeira vez

```bash
cd infra/medplum
docker compose up -d          # Medplum em 127.0.0.1:8103 (API) e :3000 (painel)
npm ci
npm run setup                 # projeto, políticas de acesso, catálogo e tutor (idempotente)
```

O spike usa as mesmas portas. Rode um ambiente de cada vez (`docker compose down` no outro).

## Do dia a dia

```bash
# 1. Importar a planilha: exporte como CSV (Arquivo → Fazer download → .csv)
npm run import -- ~/Downloads/pets.csv              # PRÉVIA: não grava nada
npm run import -- ~/Downloads/pets.csv --details    # + prévia completa em .local/importacao-previa.json
npm run import -- ~/Downloads/pets.csv --apply      # grava (pode repetir: não duplica)
#    opção: --species cao   (padrão: gato). As opções antigas em português (--aplicar, --detalhes, --especie) continuam valendo.

# 2. Registrar pesagens (histórico de peso)
npm run weight -- "Nome do pet" 4,3                          # agora (data e hora exatas)
npm run weight -- "Nome do pet" 4,1 --date 2026-10-20        # só o dia (gravado às 12:00, precisão "dia")
npm run weight -- "Nome do pet" 4,1 --date 2026-10-20T08:30  # dia e hora

# 3. Gerar o resumo em PDF para a consulta
npm run summary                    # todos os pets
npm run summary -- --pet "Nome"    # um pet
#    → .local/resumos/dev-resumo-<pet>-<data>.pdf

# Outros
npm run extra-weights -- ~/Downloads/pets.csv [--apply]   # pesos das colunas sem título depois do peso (pontual)
npm run account -- --apply                                # troca e-mail/senha do tutor (ver src/account.ts)
npm run migrate-timestamps [-- --apply]                   # converte datas antigas (só dia/mês/ano) para timestamp + precisão
npm run migrate-next-dose [-- --apply]                    # move a próxima dose das vacinas da extensão para ImmunizationRecommendation
```

## Perfis
- **`dev`** (padrão): os **dados reais** dos seus pets.
- **`teste`**: outro projeto no mesmo servidor, para dados **sintéticos**. Use `PERFIL=teste npm run ...` (ou `PROFILE=teste`; ex.: `PERFIL=teste npm run import -- ../../fixtures/planilha-exemplo.csv --apply`).

## Onde ficam os dados
- **Registros:** no Postgres do Docker (volume `petproject_medplum-postgres-data`). `docker compose down` mantém os dados. **`docker compose down -v` APAGA tudo.**
- **`.local/`** (não versionado, permissão 600): credenciais geradas (admin e tutor por perfil), prévias de importação e PDFs.
- Ainda **não há backup**. Antes de depender só disso, faça um dump: `docker compose exec postgres pg_dump -U medplum medplum > backup.sql` (guarde fora do repositório).

## Acesso pelo celular (provisório, via Tailscale)
Os PDFs de `.local/resumos/` ficam visíveis só para os aparelhos da sua rede Tailscale (nunca use `tailscale funnel`, que abre para a internet):
```bash
sudo tailscale set --operator=$USER   # uma vez
sudo tailscale serve --bg --https=8443 --set-path /resumos "$PWD/.local/resumos"
tailscale serve status                # deve dizer "(tailnet only)"
```
No celular, com o app Tailscale conectado: `https://<máquina>.<tailnet>.ts.net:8443/resumos/`. Usamos a porta 8443 porque, nesta máquina, outro contêiner Docker ocupa a 443. Para desfazer: `sudo tailscale serve reset`. O computador precisa estar ligado.

## Garantias (verificadas)
- O tutor grava os registros clínicos com a própria conta. As políticas exigem a tag `owner-reported`, bloqueiam `primarySource=true` e não permitem apagar.
- Importação e pesagem são **idempotentes**. A importação é **dry-run por padrão**.
- A saída dos comandos mostra só números de linha, IDs e contagens, nunca valores das células.
- `npm test`: testes do mapeamento da planilha com `fixtures/planilha-exemplo.csv`, incluindo um teste que fixa as chaves de importação (se mudarem, uma reimportação duplicaria registros).

## Datas
Toda data gravada é um timestamp completo (`2021-07-01T12:00:00-03:00`). Quando a origem só tem parte da data (a planilha costuma ter só mês/ano), o que falta é preenchido (dia/mês → 01, hora → 12:00) e o elemento ganha a extensão `date-precision` (`year`, `month` ou `day`). Sem a extensão, a data é exata. A exibição (PDF, app) respeita a precisão e nunca mostra a hora; o gráfico usa o timestamp. `Patient.birthDate` é exceção (tipo `date` do FHIR). Código em `src/dates.ts`.

## Próxima dose
- **Vacinas:** um `ImmunizationRecommendation` por dose aplicada (`identifier` = `recordKey(['proxima-dose', <id da Immunization>])`), com `forecastStatus` `due`, `dateCriterion` LOINC 30980-7 (*Date vaccine due*) e `supportingImmunization` apontando para a dose. Mesmas tags de origem/canal da `Immunization`.
- **Antiparasitários (`MedicationStatement`):** ainda usam a extensão provisória `next-dose-due`. Um produto que cobre mais de uma coisa (ex.: vermes + pulgas) é **um** registro com um `coding` por cobertura.
- `npm run migrate-next-dose` migra as vacinas antigas (dry-run por padrão; reversível pelo histórico).

## Óbito
- **Data:** `Patient.deceasedDateTime` (timestamp completo + `date-precision`). Não precisa de recurso novo.
- **Descrição (opcional):** um `Observation` por pet, LOINC 69453-9 (*Cause of death*), `valueString`, `effectiveDateTime` = data do óbito, `identifier` = `recordKey(['obito', <id do pet>])`.
- `npm run death -- "<pet>" --date AAAA-MM-DD [--note "..."]` (dry-run por padrão; `--apply` grava). `--undo --apply` desfaz: tira a data e marca a descrição como `entered-in-error`.
- O app do tutor esconde pets falecidos da lista e do card "Atenção". A ficha continua acessível pelo link direto.

## Código
Código em inglês; textos de saída e do PDF em português. Strings que viram dado gravado (URIs de `SYS`, códigos do catálogo, nomes legados de campo e prefixos que entram nos hashes, como `'peso'` e `'planilha-peso-avulso'`) **não** podem ser traduzidas.
