import { Link } from 'wouter';
import { ReleaseShell } from '@/components/release-shell';
import { SupportContact } from '@/pages/support';

export default function PrivacyPage() {
  return (
    <ReleaseShell eyebrow="Privacy notice" title={<>What the board <span>remembers.</span></>}
      deck="A plain account of the information Jamaican Ludi handles, written for players.">
      <section className="rl-card">
        <span className="rl-draft" data-testid="status-privacy-draft">Preparation draft</span>
        <p>This notice is a working draft prepared ahead of release. It describes how the game currently works. It is not legal advice and makes no claim of compliance with any particular law. It may change before release.</p>
      </section>
      <section className="rl-card" aria-labelledby="p-collect">
        <h2 id="p-collect">Information we handle</h2>
        <ul className="rl-list">
          <li><strong>Guest credentials.</strong> A private credential lets your browser or device return to your seat without an account.</li>
          <li><strong>Room details.</strong> The nickname, corner name and colour you choose, visible to others at your table, plus game moves and table messages.</li>
          <li><strong>Optional account.</strong> If you sign in, our authentication provider handles your email address and sign-in details. Games you link to the account build your private record, move totals, daily activity, streaks and earned milestones. Daily play uses Jamaica calendar days.</li>
          <li><strong>Private feedback.</strong> Ratings and comments you choose to send. Feedback is kept separate from accounts. Hashed counters are used to limit abuse.</li>
          <li><strong>Usage summaries.</strong> Summary events such as a game being completed, with player count and mode, help improve the game. A private administrator dashboard shows aggregate game activity, account registrations and short-lived estimates of human devices active at tables. It does not expose an individual guest browsing history.</li>
          <li><strong>Optional adult profiles.</strong> Adults may explicitly choose to share an age range, country/region and gender with the game administrator. No exact birth date or GPS location is requested. Sharing is optional and not required to play. At first set-up, one agreement covers these answers, individual online move counts, play frequency and last-played dates, and both public leaderboards; practice, guests and computers are excluded from that individual reporting.</li>
          <li><strong>Profile controls.</strong> You can edit or remove optional answers on the Profile page. Removing the profile, or disabling optional usage collection, removes the associated optional usage history. Ordinary game records are a separate feature.</li>
          <li><strong>Table alerts.</strong> If you turn on notifications in the phone app, we keep that phone’s notification address for that waiting table and send short alerts through Expo and Apple or Google. It is removed when the game starts, or with later clean-up after about a week.</li>
          <li><strong>Local practice.</strong> Practice games are saved in that browser or mobile app’s local storage only and are not sent to the game server.</li>
        </ul>
      </section>
      <section className="rl-card">
        <h2>Public leaderboard</h2>
        <p>Viewing the leaderboard needs no account. Appearing on it is optional and separate from per-table sharing. Signed-in adults can join both leaderboards with the single agreement at set-up, or later from a leaderboard page. Only players who state they are 18 or older (a self-declaration, not age verification) and agree are listed. We publish just the name you type and your lifetime count of verified first places in normal online games, including tables with computer players; practice, guest games and forfeit wins do not count. You can change your name or withdraw at any time; withdrawing removes the public entry but keeps your records and badges.</p>
      </section>
      <section className="rl-card">
        <h2>Quick Match and table talk</h2>
        <p>Quick Match is a separate, opt-in public mode for four human guests. It shows the name you type and an original illustrated avatar, not your account name or photo. Do not use your full name or contact details; names with links, phone numbers or obvious abuse are refused. Guest entry asks for no birthday, demographics or new account. An existing signed-in adult may explicitly link a game to private records after an adult self-declaration; this is not age verification or consent to public rankings or individual usage tracking.</p>
        <p>Table talk accepts preset messages only. Current assigned players can mute everyone, mute or block another player, and send a preset-reason report. Blocking suppresses messages and avoids future intentional matches for known safety identities; it does not remove a player from the current game. Clearing credentials or changing identities can evade anonymous blocks. Photos, free text, links, voice, attachments and private messaging are not offered.</p>
        <p>Chat keeps at most 100 messages per table and displays up to 40 from the previous 24 hours. Reports keep up to five relevant preset messages for owner review for 30 days. Saved mutes and blocks expire 180 days after their last change; short-lived abuse counters expire after 24 hours of inactivity. Automated cleanup runs periodically, so deletion follows those periods on the next cleanup cycle. Safety identities are private, non-authorizing pseudonyms, not public account identifiers. Reset your saved mutes and blocks from Quick Match; this does not erase reports or bypass abuse limits.</p>
        <p>An expired waiting seat is released. After a game starts, a disconnected seat is not replaced and the server turn clock continues. Finished public tables are removed after 24 hours without game updates; ordinary account records remain separate. Account deletion removes account-linked public messages, reports, safety settings and assignments as well as forfeiting the linked seat. Profile-photo publication remains unavailable. This feature makes no claim of legal compliance.</p>
      </section>
      <section className="rl-card" aria-labelledby="p-ads">
        <h2 id="p-ads">Advertising and cookies</h2>
        <p>To keep Jamaican Ludi free to play, we may display clearly labelled third-party advertisements (such as Google AdSense on the web or Google AdMob in the mobile app) in non-gameplay areas like the home page, rules, waiting lobbies, and between rounds. Ads are never placed over the board or dice controls.</p>
        <p>Third-party ad vendors, including Google, may use cookies or device identifiers to serve ads based on your prior visits. When ads are active, visitors can choose non-personalized (family-safe) ads at any time, and players who confirm they are under 18 receive non-personalized ads only. You can also manage or opt out of personalized Google advertising at <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" className="rl-link">Google Ad Settings</a>.</p>
      </section>
      <section className="rl-card">
        <h2>Who helps run it</h2>
        <p>Clerk manages sign-in for optional accounts. Replit hosts the game services and database. Apple or Google handles any public app-store review you choose to leave; those reviews are not our private feedback inbox. Store download totals, when available, are separate aggregate figures imported by the administrator from store reports, not estimates based on individual players.</p>
        <p><strong>Younger players.</strong> Guest play remains available to all ages. The new account-creation screens ask an adult/under-18 self-declaration before showing signup details. New accounts and optional demographic profiles are offered only to adults for now; a verified parental-consent flow is not yet available. The declaration is not age verification or a guarantee of legal compliance. Provider-side signup and children’s privacy requirements still need release review.</p>
      </section>
      <section className="rl-card">
        <h2>Deleting your account</h2>
        <p>Deleting your account removes your sign-in identity with the authentication provider, deletes your milestone progress, daily activity, optional profile and optional individual usage history, and unlinks or anonymises your personal game records. Some information may remain: hashed security values used to revoke access, and anonymous results that keep other players' games accurate.</p>
        <p>Deletion forfeits account-linked seats and clears earlier activity messages at affected tables to remove personal nicknames. Start from the <Link href="/delete-account" className="rl-link">account deletion page</Link>, or Your corner in the mobile app. Local practice remains until you reset it or clear that browser/app’s local data.</p>
      </section>
      <section className="rl-card">
        <h2>Feedback comments</h2>
        <p>Please do not include sensitive personal information in feedback comments. Private feedback is not attached to a sign-in account and is not automatically removed by deleting an account. Contact support about removing a particular note.</p>
      </section>
      <section className="rl-card">
        <h2>Questions</h2>
        <p>The Quick Match retention periods above describe its current safeguards. Other retention periods still need final review for this draft. For questions, contact support.</p>
        <SupportContact />
      </section>
    </ReleaseShell>
  );
}
