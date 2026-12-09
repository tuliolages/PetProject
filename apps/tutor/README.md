# App do tutor (PWA)

App web instalável no celular: lista de pets com busca e ordenação, ficha do pet (vacinas, antiparasitários, testes, condições) com a **origem** de cada dado, e **histórico de peso** com gráfico e registro rápido.

- React + Vite + `@medplum/react-hooks`, CSS próprio (mobile-first), sem biblioteca de UI.
- Código em inglês; textos da interface via i18n tipado em `src/i18n/` (começa com `pt-BR`; outro idioma precisa ter as mesmas chaves ou o build falha).
- App e API no **mesmo endereço**: o servidor do app repassa `/fhir`, `/auth` e `/oauth2` ao Medplum (`127.0.0.1:8103`). Sem mudança de CORS e o Medplum continua fechado.
- O service worker guarda só os arquivos do app, **nunca** respostas da API.
- Pesagens usam a mesma chave da linha de comando (`npm run weight` em `infra/medplum`): app e CLI não duplicam.
- "Marcar como erro" = `entered-in-error` (some do histórico, continua guardado). Apagar é bloqueado pela política.

## Rodar
Pré-requisito: o Medplum de `infra/medplum` no ar.
```bash
npm ci
npm run dev      # desenvolvimento, http://127.0.0.1:5180
npm run serve    # build + servidor de produção na mesma porta
```

## No celular (Tailscale, só na sua rede)
1. Deixe o app rodando sempre, como serviço do usuário (o arquivo tem os comandos para instalar e remover):
   ```bash
   ln -sf "$PWD/deploy/petproject-tutor.service" ~/.config/systemd/user/
   systemctl --user daemon-reload && systemctl --user enable --now petproject-tutor
   ```
2. Publique na rede Tailscale, porta 10000 (nunca `funnel`):
   ```bash
   sudo tailscale serve --bg --https=10000 http://127.0.0.1:5180
   ```
3. No celular: `https://<máquina>.<tailnet>.ts.net:10000/` → menu do navegador → **Adicionar à tela inicial**.

Login: e-mail e senha do tutor em `infra/medplum/.local/dev-tutor.json` (gerados no setup). Veja no seu terminal, não cole em lugar nenhum.
