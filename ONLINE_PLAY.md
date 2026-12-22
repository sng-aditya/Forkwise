# Playing with a friend

Open Play, choose Create a game, select a time control and color, and create the link. Send the link to your opponent. They enter a name and join on their own device. The clock starts when both players join. Same-device pass and play remains available under How to play.

Play bots includes all available engine levels, preset time controls, and custom time controls. Finished games offer a rematch, a new game, and review when moves are available.

## Running locally

Run `npm install` and `npm run dev`. The development server stores shared games in memory. Both devices must reach the same server address. A localhost link only works on the device that created it. For a trusted local network, start Vite with `npm run dev -- --host 0.0.0.0` and open its network address on both devices. Restarting the server clears local games.

## Deployment

The included Netlify configuration routes game requests to a Netlify Function and stores games in Netlify Blobs. Deploy the project to Netlify with Functions and Blobs available. The public site address is used for invitation links. Static hosting alone cannot run shared games.

Run `npm test` for game-service and development-server checks and `npm run build` for the production build.
