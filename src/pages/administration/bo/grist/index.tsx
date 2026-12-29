import { Top250TableSection } from '@/components/top250/TableSection';
import { fr } from '@codegouvfr/react-dsfr';
import Button from '@codegouvfr/react-dsfr/Button';
import Alert from '@codegouvfr/react-dsfr/Alert';
import { useEffect, useRef, useState } from 'react';
import Input from '@codegouvfr/react-dsfr/Input';
import { StickyFooter } from '@/components/top250/table/StickyFooter';
import { LightSelect } from '@/components/generic/LightSelect';
import { Loader } from '@/components/generic/Loader';
import { Modal } from '@/components/generic/Modal';
import { ISODateFormatToSimplifiedDate } from '@/utils/tools';
import { tss } from 'tss-react';
import { GristEdition } from '@/trpc/routers/grist';
import { trpc } from '@/utils/trpc';

export default function Grist() {
	const { classes, cx } = useStyles();

	const [selectedEdition, setSelectedEdition] = useState<GristEdition | null>(
		null
	);
	const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
	const [isPublishing, setIsPublishing] = useState<boolean>(false);
	const [published, setIsPublished] = useState<boolean>(false);
	const [publishError, setPublishError] = useState<string | null>(null);
	const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

	const { data: editionsQuery, isLoading: isLoadingEditions } =
		trpc.grist.getEditions.useQuery();
	const editions = editionsQuery?.data || [];

	const { data: versionsQuery } = trpc.versions.getList.useQuery();
	const versionsList = versionsQuery?.data || [];

	const { data: proceduresQuery, isLoading: isLoadingProcedures } =
		trpc.grist.getProcedures.useQuery(
			{ edition: selectedEdition?.id || 0 },
			{ enabled: !!selectedEdition }
		);
	const procedures = proceduresQuery?.data || [];
	const publishMutation = trpc.editions.publish.useMutation();

	const isLoading = isLoadingEditions || isLoadingProcedures;

	const inputRef = useRef<HTMLInputElement>(null);
	const startDateRef = useRef<HTMLInputElement>(null);
	const endDateRef = useRef<HTMLInputElement>(null);

	const yearMonthFr = new Date().toLocaleString('fr-FR', {
		month: 'long',
		year: 'numeric'
	});
	const defaultEditionName =
		yearMonthFr.charAt(0).toUpperCase() + yearMonthFr.slice(1);

	useEffect(() => {
		if (editions.length > 0) {
			setSelectedEdition(editions[0]);
		}
	}, [editions]);

	useEffect(() => {
		if (versionsList.length > 0 && selectedVersion === null) {
			setSelectedVersion(versionsList[0].number);
		}
	}, [versionsList]);

	const publish = async () => {
		const editionName = !!inputRef.current?.value
			? inputRef.current?.value
			: defaultEditionName;

		const startDate = startDateRef.current?.value;
		const endDate = endDateRef.current?.value;

		if (!startDate || !endDate || !selectedEdition) return;

		setIsModalOpen(false);
		setIsPublished(false);
		setPublishError(null);
		setIsPublishing(true);

		try {
			await publishMutation.mutateAsync({
				name: editionName,
				start_date: new Date(startDate),
				end_date: new Date(endDate),
				gristEditionId: selectedEdition.id,
				version: selectedVersion ?? 2
			});
			setIsPublished(true);
		} catch (err) {
			console.error('Failed to publish edition:', err);
			setPublishError(err instanceof Error ? err.message : String(err));
		} finally {
			setIsPublishing(false);
		}
	};

	if (isPublishing)
		return <Loader loadingMessage="Publication de l'édition en cours" />;

	return (
		<div className={cx(classes.root)}>
			<div className={cx(fr.cx('fr-container', 'fr-mb-10v'))}>
				<h2>Prévisualisation à partir de Grist</h2>
				<div className={cx(classes.selectsRow)}>
					<div>
						<LightSelect
							label="Édition cible de Grist"
							id="selecteur-editions"
							options={editions.map(e => ({
								label: e.name,
								value: e.name
							}))}
							onChange={e => {
								const matchingEdition = editions.find(
									edition => edition.name === e
								);
								if (matchingEdition) setSelectedEdition(matchingEdition);
							}}
						/>
					</div>
					<div>
						<LightSelect
							label="Version"
							id="selecteur-version"
							options={versionsList.map(v => ({
								label: v.name,
								value: String(v.number)
							}))}
							defaultValue={
								versionsList.length ? String(versionsList[0].number) : undefined
							}
							onChange={v => {
								// LightSelect appelle onChange avec une valeur vide au montage
								if (v) setSelectedVersion(Number(v));
							}}
						/>
					</div>
				</div>
				<p>
					Cet espace d&apos;administration vous permet de publier une nouvelle
					édition du top 250 des démarches en direct depuis les données de
					Grist. Sélectionnez l&apos;édition cible de Grist, puis prévisualisez
					les données de celle-ci. Vous pouvez ainsi publier des éditions dans
					l&apos;Observatoire à la volée en cliquant sur &quot;Publier
					l&apos;édition&quot;. Les éditions créées sont accessibles depuis
					l&apos;onglet &quot;Mes éditions&quot;.
				</p>
			</div>
			{isLoading || !procedures.length ? (
				<Loader loadingMessage="Chargement des données à partir de Grist..." />
			) : (
				<>
					{published && (
						<div className={cx(fr.cx('fr-container', 'fr-mb-10v'))}>
							<Alert
								closable
								description="Retrouvez votre édition fraichement crée dans l'onglet « Mes Édition »"
								onClose={() => {
									setIsPublished(false);
								}}
								severity="success"
								title="L'édition a bien été publiée"
							/>
						</div>
					)}
					{publishError && (
						<div className={cx(fr.cx('fr-container', 'fr-mb-10v'))}>
							<Alert
								closable
								description={publishError}
								onClose={() => setPublishError(null)}
								severity="error"
								title="La publication a échoué"
							/>
						</div>
					)}
					<div className={cx(fr.cx('fr-container'), classes.controlPanel)}>
						<Button
							type="button"
							onClick={() => {
								setIsModalOpen(true);
								setTimeout(() => {
									startDateRef?.current?.setAttribute(
										'value',
										ISODateFormatToSimplifiedDate(
											selectedEdition?.start_jdma_date || ''
										)
									);
									endDateRef?.current?.setAttribute(
										'value',
										ISODateFormatToSimplifiedDate(
											selectedEdition?.end_jdma_date || ''
										)
									);
								}, 200);
							}}
						>
							Publier l&apos;édition
						</Button>
					</div>
					<div className={cx(classes.tableContainer)}>
						<div className={fr.cx('fr-container', 'fr-px-5v')}>
							<Top250TableSection
								procedures={procedures}
								version={selectedVersion ?? undefined}
							/>
						</div>
						<StickyFooter proceduresCount={procedures.length} isAdmin />
					</div>
				</>
			)}
			{isModalOpen && (
				<Modal
					title="Création d'une édition"
					buttons={[]}
					onClose={() => {
						setIsModalOpen(false);
					}}
				>
					<form onSubmit={e => e.preventDefault()}>
						<Input
							hintText="Le nom de l'édition apparaitra dans le menu déroulant des éditions sur le top 250."
							label="Nom de l'édition"
							stateRelatedMessage="Veuillez donner un nom à votre édition"
							state="default"
							nativeInputProps={{
								name: 'editionName',
								placeholder: defaultEditionName,
								ref: inputRef
							}}
						/>
						<Input
							label="Date de début JDMA"
							stateRelatedMessage="Veuillez spécifier une date de début"
							state="default"
							nativeInputProps={{
								name: 'start_date',
								ref: startDateRef,
								type: 'date',
								required: true
							}}
						/>
						<Input
							label="Date de fin JDMA"
							stateRelatedMessage="Veuillez spécifier une date de fin"
							state="default"
							nativeInputProps={{
								name: 'end_date',
								ref: endDateRef,
								type: 'date',
								required: true
							}}
						/>
						<Button
							onClick={publish}
							type="submit"
							className={cx(classes.submit)}
						>
							Publier
						</Button>
					</form>
				</Modal>
			)}
		</div>
	);
}

const useStyles = tss.withName(Grist.name).create(() => ({
	root: {
		paddingTop: fr.spacing('10v')
	},
	selectsRow: {
		display: 'flex',
		gap: fr.spacing('6v'),
		alignItems: 'center',
		flexWrap: 'wrap'
	},
	controlPanel: {
		paddingBottom: fr.spacing('10v'),
		display: 'flex',
		justifyContent: 'end'
	},
	tableContainer: {
		paddingTop: fr.spacing('6v'),
		backgroundColor: fr.colors.decisions.background.contrast.info.default,
		['.fr-container']: {
			maxWidth: 1440
		}
	},
	submit: {
		display: 'block',
		marginLeft: 'auto',
		marginBottom: fr.spacing('8v'),
		width: '8rem'
	}
}));
