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
          <li><strong>Usage summaries.</strong> Summary events such as a game being completed, with player count and mode, used to understand how the game is played.</li>
          <li><strong>Local practice.</strong> Practice games are saved in that browser or mobile app’s local storage only and are not sent to the game server.</li>
        </ul>
      </section>
      <section className="rl-card">
        <h2>Who helps run it</h2>
        <p>Clerk manages sign-in for optional accounts. Replit hosts the game services and database. Apple or Google handles any public app-store review you choose to leave; those reviews are not our private feedback inbox.</p>
      </section>
      <section className="rl-card">
        <h2>Deleting your account</h2>
        <p>Deleting your account removes your sign-in identity with the authentication provider, deletes your milestone progress and daily activity, and unlinks or anonymises your personal game records. Some information may remain: hashed security values used to revoke access, and anonymous results that keep other players' games accurate.</p>
        <p>Deletion forfeits account-linked seats and clears earlier activity messages at affected tables to remove personal nicknames. Start from the <Link href="/delete-account" className="rl-link">account deletion page</Link>, or Your corner in the mobile app. Local practice remains until you reset it or clear that browser/app’s local data.</p>
      </section>
      <section className="rl-card">
        <h2>Feedback comments</h2>
        <p>Please do not include sensitive personal information in feedback comments. Private feedback is not attached to a sign-in account and is not automatically removed by deleting an account. Contact support about removing a particular note.</p>
      </section>
      <section className="rl-card">
        <h2>Questions</h2>
        <p>Retention periods have not been finalised for this draft. For questions, contact support.</p>
        <SupportContact />
      </section>
    </ReleaseShell>
  );
}
