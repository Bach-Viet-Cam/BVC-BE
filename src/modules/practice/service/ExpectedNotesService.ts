import AppError from '../../../utils/AppError.ts';
import RhythmClientService from '../../audio/service/RhythmClientService.ts';
import PracticeConstant from '../constant/PracticeConstant.ts';
import PracticeSubmissionRepository from '../repository/PracticeSubmissionRepository.ts';
import ExpectedNotesBuilderService from './ExpectedNotesBuilderService.ts';

const { messages } = PracticeConstant;

// Notes of a sheet's reference recording for the live note check on the solo and ensemble record screens.
// Built from the Rhythm template analysis; an analysis never changes, so the notes are kept in memory by its id.
export default class ExpectedNotesService {
  private static readonly cache = new Map<string, Practice.ExpectedNoteDTO[]>();

  constructor(
    private readonly repository: PracticeSubmissionRepository = new PracticeSubmissionRepository(),
    private readonly client: RhythmClientService = new RhythmClientService()
  ) {}

  async get(sheetMusicId: string): Promise<Practice.ExpectedNotesDTO> {
    const sheet = await this.repository.findExpectedNotesSheet(sheetMusicId);
    if (!sheet) throw AppError.notFound(messages.SHEET_NOT_FOUND);
    if (sheet.analysisStatus !== 'READY' || !sheet.analysisJobId) throw this.unavailable();
    return { referenceBpm: sheet.piece.bpm, notes: await this.loadNotes(sheet.analysisJobId) };
  }

  private async loadNotes(analysisId: string): Promise<Practice.ExpectedNoteDTO[]> {
    const cached = ExpectedNotesService.cache.get(analysisId);
    if (cached) return cached;
    const raw = await this.client.getTemplateArtifact(analysisId);
    if (raw === null) throw this.unavailable();
    let notes: Practice.ExpectedNoteDTO[];
    try {
      notes = ExpectedNotesBuilderService.build(ExpectedNotesBuilderService.parse(raw));
    } catch (error) {
      console.error(`Không thể dựng nốt mẫu từ phân tích ${analysisId}:`, error instanceof Error ? error.message : error);
      throw this.unavailable();
    }
    ExpectedNotesService.remember(analysisId, notes);
    return notes;
  }

  // Oldest entry leaves first once the cache is full
  private static remember(analysisId: string, notes: Practice.ExpectedNoteDTO[]): void {
    if (ExpectedNotesService.cache.size >= PracticeConstant.expectedNotes.CACHE_SIZE) {
      const oldest = ExpectedNotesService.cache.keys().next().value;
      if (oldest !== undefined) ExpectedNotesService.cache.delete(oldest);
    }
    ExpectedNotesService.cache.set(analysisId, notes);
  }

  private unavailable(): AppError {
    return new AppError(messages.EXPECTED_NOTES_UNAVAILABLE, 422);
  }
}
