import type { ReactNode } from 'react';
import { APP_NAME, pageTitle } from '@/shared/config/app';
import { DATA_CONTROLLER, PRIVACY_UPDATED_ON } from '@/shared/config/publicPages';
import styles from './PrivacyPage.module.scss';

/**
 * The privacy policy (ARCHITECTURE.md §9), linked from the footer, the consent box, the mobile app
 * and the store listings. It describes what the code does: any change to what is stored, shared,
 * kept or sent to a third party changes this page too, and its date.
 */
export function PrivacyPage() {
  return (
    <article className={styles.page}>
      <title>{pageTitle('Confidentialité')}</title>
      <header className={styles.header}>
        <h1 className={styles.title}>Confidentialité</h1>
        <p className={styles.date}>Mise à jour le {PRIVACY_UPDATED_ON}</p>
      </header>

      <Section title="En bref">
        <ul>
          <li>Tes mesures, tes notes et ton carnet ne sont montrés à aucun autre plongeur.</li>
          <li>
            Tes données de plongée ne sont utilisées qu’avec ton accord, pour tenir ton carnet.
          </li>
          <li>Pas de publicité, pas de mesure d’audience, pas de vente de données.</li>
          <li>Tu peux supprimer ton compte et ton carnet à tout moment, depuis l’application.</li>
        </ul>
      </Section>

      <Section title="Qui est responsable de tes données">
        <p>
          {APP_NAME}, le site edeep-diving.com et l’application mobile sont édités par{' '}
          {DATA_CONTROLLER.name}, responsable du traitement. Pour toute question ou demande sur tes
          données&nbsp;: <a href={`mailto:${DATA_CONTROLLER.email}`}>{DATA_CONTROLLER.email}</a>.
        </p>
      </Section>

      <Section title="Les données que nous enregistrons">
        <ul>
          <li>
            <strong>Ton compte</strong>&nbsp;: adresse e-mail, mot de passe (jamais gardé en clair),
            prénom, nom si tu le donnes, niveau de plongée, pseudo si tu en choisis un.
          </li>
          <li>
            <strong>Tes plongées</strong>&nbsp;: date, heure, site, conditions, centre, profondeur,
            durée, paliers, gaz, températures, matériel, lestage, observations et notes. Certaines
            sont des données de santé, comme les profondeurs, les durées, les paliers ou un incident
            raconté dans tes notes.
          </li>
          <li>
            <strong>Tes sites</strong>&nbsp;: nom, lieu, position sur la carte, profondeurs et notes
            d’accès.
          </li>
          <li>
            <strong>Tes contacts de palanquée</strong>&nbsp;: prénom, nom et niveau des plongeurs
            que tu ajoutes. Toi seul les vois. N’écris rien sur leur santé.
          </li>
          <li>
            <strong>Tes connexions</strong>&nbsp;: les plongeurs avec qui tu es connecté, tes
            demandes, tes blocages et les plongées que l’on t’a proposées.
          </li>
          <li>
            <strong>La sécurité</strong>&nbsp;: tes sessions ouvertes, la date de tes accords, et un
            journal des événements du compte (connexion, mot de passe changé…) qui ne contient ni
            adresse IP ni appareil.
          </li>
        </ul>
        <p>
          Ton adresse IP sert à limiter les tentatives de connexion&nbsp;; elle reste en mémoire
          vive et n’est pas inscrite dans notre base. En cas d’erreur technique, le serveur peut la
          noter avec la page demandée, dans un journal de taille limitée, effacé au fur et à mesure.
        </p>
      </Section>

      <Section title="Pourquoi, et sur quelle base">
        <ul>
          <li>
            <strong>Tenir ton carnet</strong>&nbsp;: ton accord explicite, demandé à la première
            connexion, car il contient des données de santé.
          </li>
          <li>
            <strong>Gérer ton compte et tes connexions avec d’autres plongeurs</strong>&nbsp;: le
            service que tu nous demandes (exécution du contrat).
          </li>
          <li>
            <strong>Protéger les comptes et sauvegarder les données</strong>&nbsp;: notre intérêt
            légitime à fournir un service sûr.
          </li>
        </ul>
        <p>
          Tu peux retirer ton accord à tout moment en supprimant ton compte&nbsp;: sans lui, nous ne
          pouvons pas tenir ton carnet. Aucune décision automatisée n’est prise à partir de tes
          données.
        </p>
      </Section>

      <Section title="Ce que voient les autres plongeurs">
        <ul>
          <li>
            <strong>Quand tu partages une plongée.</strong> Si tu ajoutes à ta palanquée un contact
            relié à un plongeur connecté, il reçoit la date, l’heure, le site et sa position, les
            conditions, le centre, ton nom et celui des membres avec qui il est lui-même connecté.
            Il ne reçoit jamais ta profondeur, ta durée, tes paliers, ton matériel ni tes notes.
          </li>
          <li>
            <strong>Quand on te cherche.</strong> Personne ne peut te trouver par ton pseudo, sauf
            si tu l’actives. Il faut alors le pseudo exact, qui montre ton prénom et ton nom.
          </li>
          <li>
            <strong>Quand tu montres ton QR code ou ton lien.</strong> Un plongeur connecté à son
            compte qui l’ouvre voit ton prénom et ton nom. Tu peux changer ce code quand tu veux.
          </li>
        </ul>
        <p>
          Une plongée acceptée par ton binôme devient la sienne&nbsp;: elle reste dans son carnet
          même si tu supprimes la tienne, ou ton compte. De même, le nom qu’un plongeur a noté dans
          ses propres contacts reste chez lui.
        </p>
      </Section>

      <Section title="Qui d’autre y a accès">
        <ul>
          <li>
            <strong>L’administrateur d’{APP_NAME}</strong> a un accès technique au serveur, pour
            l’exploiter et le réparer. L’outil d’administration ne montre aucune donnée de plongée.
          </li>
          <li>
            <strong>OVHcloud</strong> (OVH SAS, France) héberge le service à Londres, au
            Royaume-Uni, et les sauvegardes chiffrées à Gravelines, en France, et reçoit les e-mails
            que tu nous écris. La Commission européenne reconnaît que le Royaume-Uni protège les
            données de façon équivalente.
          </li>
          <li>
            <strong>OpenFreeMap</strong> (Hyperknot Software Kft., Hongrie) fournit le fond de
            carte. Quand une carte s’affiche, ton appareil lui demande directement les images&nbsp;:
            il reçoit ton adresse IP et la zone regardée, jamais ton compte ni tes plongées. Il
            passe par Cloudflare, qui peut traiter ces demandes hors d’Europe. Voir{' '}
            <a href="https://openfreemap.org/privacy/" target="_blank" rel="noopener noreferrer">
              sa politique (en anglais, nouvel onglet)
            </a>
            .
          </li>
        </ul>
        <p>
          Sur la carte du site web, le bouton qui centre sur ta position demande d’abord ton
          autorisation dans le navigateur. Ta position sert à centrer la carte et ne nous est pas
          envoyée&nbsp;; la zone affichée est alors demandée à OpenFreeMap. L’application mobile
          n’utilise pas ta position.
        </p>
      </Section>

      <Section title="Combien de temps">
        <ul>
          <li>
            <strong>Ton compte et ton carnet</strong>&nbsp;: tant que ton compte existe.
          </li>
          <li>
            <strong>Une plongée supprimée</strong>&nbsp;: elle disparaît aussitôt de ton carnet,
            puis elle est effacée de notre base après 90 jours, le temps que tous tes appareils le
            sachent.
          </li>
          <li>
            <strong>Ton compte supprimé</strong>&nbsp;: toutes ses données sont effacées aussitôt de
            notre base. Seule reste, 180 jours, la date d’une suppression, sans rien qui te désigne.
          </li>
          <li>
            <strong>Les sauvegardes</strong>&nbsp;: elles sont chiffrées et effacées au bout de 30
            jours environ. Une donnée supprimée peut donc y rester jusque-là.
          </li>
          <li>
            <strong>Le journal de sécurité</strong>&nbsp;: 180 jours.
          </li>
          <li>
            <strong>Tes sessions</strong>&nbsp;: 24 heures sur le web, ou 180 jours au plus avec
            «&nbsp;Rester connecté&nbsp;» (30 jours sans activité)&nbsp;; sur mobile, 180 jours au
            plus (90 jours sans activité).
          </li>
        </ul>
      </Section>

      <Section title="Sur ton appareil">
        <ul>
          <li>
            <strong>Sur le web</strong>, un seul cookie, nécessaire pour rester connecté&nbsp;: il
            ne demande donc pas ton accord. Les brouillons de plongée sont gardés dans ton
            navigateur, 30 jours au plus, et effacés à la déconnexion.
          </li>
          <li>
            <strong>Dans l’application mobile</strong>, ton carnet est copié sur le téléphone pour
            être lisible sans réseau. Cette copie est chiffrée et exclue des sauvegardes iCloud et
            Google. Elle est effacée quand tu te déconnectes ou supprimes ton compte depuis
            l’application.
          </li>
          <li>
            <strong>Si ta session expire</strong>, la copie reste sur le téléphone, chiffrée et
            illisible sans te reconnecter. C’est aussi le cas si tu supprimes ton compte depuis le
            web&nbsp;: utilise alors «&nbsp;Effacer les données de cet appareil&nbsp;» sur l’écran
            de connexion.
          </li>
        </ul>
      </Section>

      <Section title="Tes droits">
        <p>
          Tu peux demander l’accès à tes données, leur correction, leur effacement, la limitation de
          leur usage ou une copie dans un format réutilisable. Tu peux aussi t’opposer à ce qui
          repose sur notre intérêt légitime.
        </p>
        <ul>
          <li>
            <strong>Depuis {APP_NAME}</strong>&nbsp;: modifier ou supprimer tes plongées, changer
            ton mot de passe, supprimer ton compte dans les réglages.
          </li>
          <li>
            <strong>Pour le reste</strong>, dont une copie de tes données ou la correction de ton
            nom ou de ton e-mail&nbsp;: écris à{' '}
            <a href={`mailto:${DATA_CONTROLLER.email}`}>{DATA_CONTROLLER.email}</a>. Nous répondons
            sous un mois.
          </li>
          <li>
            <strong>Si un plongeur t’a ajouté à ses contacts</strong>, tu as les mêmes droits, même
            sans compte.
          </li>
        </ul>
        <p>
          Si notre réponse ne te convient pas, tu peux saisir la CNIL sur{' '}
          <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener noreferrer">
            cnil.fr (nouvel onglet)
          </a>
          .
        </p>
      </Section>

      <Section title="Âge minimum">
        <p>
          Il faut avoir 15 ans pour créer un compte. En dessous, l’accord d’un parent est
          nécessaire&nbsp;: écris-nous avant de t’inscrire.
        </p>
      </Section>

      <Section title="Si cette page change">
        <p>
          La date en haut de page indique la dernière mise à jour. Si l’usage de tes données de
          plongée change, nous te redemandons ton accord dans l’application avant de continuer.
        </p>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>{title}</h2>
      {children}
    </section>
  );
}
