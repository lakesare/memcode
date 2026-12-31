import knex from '#~/db/knex.js';
import { mustBeAuthenticated } from '#~/services/auth.js';
import folderApi from '#~/services/folderApi.js';
import publicFolders from '#~/services/publicFolders.js';
import NotificationModel from '#~/models/NotificationModel.js';

// [claude comment] "Books" holds the courses made by "Add as flashcard" in the reader - shown on the right, next to "All"
const folders = folderApi({
  table: 'courseFolder',
  pinnedName: 'Books',
  moveContentsUp: (trx, folder) => trx('coursePlacement').where({ folderId: folder.id }).update({ folderId: folder.parentId })
});

// [claude comment] puts a course made from a book into the "Books" folder, making the folder if there's none yet
const placeInBooksFolder = async (trx, userId, courseId) => {
  const folderId = await folders.pinnedFolderIdOf(trx, userId);
  await trx('coursePlacement')
    .insert({ userId, courseId, folderId })
    .onConflict(['userId', 'courseId']).merge();
};

// [claude comment] answers { folders, placements: [{ courseId, folderId }] } - a course with no placement is in "All"
const getMyCourseFolders = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const placements = await knex('coursePlacement').where({ userId: request.currentUser.id }).select('courseId', 'folderId');
  response.success({ folders: await folders.getMyFolders(request.currentUser.id), placements });
};

// [claude comment] body: { placements: [{ courseId, folderId }] } - folderId null puts the course into "All"
const placeCourses = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const userId = request.currentUser.id;
  const placements = (request.body['placements'] || []).slice(0, 2000).map((p) => ({
    userId,
    courseId: parseInt(p.courseId),
    folderId: p.folderId ? parseInt(p.folderId) : null
  }));
  if (placements.some((p) => !Number.isInteger(p.courseId))) {
    return response.validation(['Every course needs a course id']);
  }
  const folderIds = [...new Set(placements.map((p) => p.folderId).filter(Boolean))];
  const ownFolders = folderIds.length ? await knex('courseFolder').where({ userId }).whereIn('id', folderIds) : [];
  if (ownFolders.length !== folderIds.length) return response.validation(['Folder not found']);
  if (placements.length) {
    await knex('coursePlacement').insert(placements).onConflict(['userId', 'courseId']).merge();
  }
  response.success({});
};

// [claude comment] body: { folderId, ifPublic } - switches the folder and every folder nested in it; answers { folderIds }
const setFolderPublic = async (request, response) => {
  const folder = await folders.mustOwnFolder(request.body['folderId'], request.currentUser);
  const folderIds = (await knex.raw(`
    WITH RECURSIVE tree AS (
      SELECT id FROM course_folder WHERE id = ?
      UNION ALL
      SELECT f.id FROM course_folder f JOIN tree ON f.parent_id = tree.id
    )
    UPDATE course_folder SET if_public = ? WHERE id IN (SELECT id FROM tree)
    RETURNING id
  `, [folder.id, request.body['ifPublic'] === true])).rows.map((row) => row.id);
  response.success({ folderIds });
};

// [claude comment] body: { folderId } - makes public the private courses the user made in the folder and in the folders nested in it; answers { courseIds }
const makeCoursesPublic = async (request, response) => {
  const folder = await folders.mustOwnFolder(request.body['folderId'], request.currentUser);
  const courseIds = (await knex.raw(`
    WITH RECURSIVE tree AS (
      SELECT id FROM course_folder WHERE id = ?
      UNION ALL
      SELECT f.id FROM course_folder f JOIN tree ON f.parent_id = tree.id
    )
    UPDATE course SET if_public = true
    WHERE NOT if_public AND user_id = ?
      AND id IN (SELECT course_id FROM course_placement WHERE user_id = ? AND folder_id IN (SELECT id FROM tree))
    RETURNING id
  `, [folder.id, request.currentUser.id, request.currentUser.id])).rows.map((row) => row.id);
  response.success({ courseIds });
};

const notFound = (response) => response.validation(['Folder not found']);

// [claude comment] body: { searchString } | { userId } | { courseId }
const getPublicFolders = async (request, response) => {
  if (request.body['searchString'] && request.body['searchString'].trim()) {
    response.success(await publicFolders.searchFolders(request.body['searchString'], 6));
  } else if (request.body['userId']) {
    response.success(await publicFolders.foldersOfUser(parseInt(request.body['userId'])));
  } else if (request.body['courseId']) {
    response.success(await publicFolders.foldersOfCourse(parseInt(request.body['courseId'])));
  } else {
    response.success([]);
  }
};

const getFolderCourses = async (request, response) => {
  const folderId = parseInt(request.body['folderId']);
  const own = request.currentUser && Number.isInteger(folderId) ? await knex('courseFolder').where({ id: folderId, userId: request.currentUser.id }).first('id', 'userId') : null;
  const visible = own ? null : await publicFolders.visibleFolderOf(folderId);
  if (!own && !visible) return notFound(response);
  const courses = await knex('coursePlacement')
    .join('course', 'course.id', 'coursePlacement.courseId')
    .where({ 'coursePlacement.userId': own ? own.userId : visible.folder.userId, 'coursePlacement.folderId': folderId })
    .modify((query) => { if (!own) query.where('course.ifPublic', true); })
    .modify((query) => {
      if (request.currentUser) query.whereNotExists(knex('courseUserIsLearning').whereRaw('course_user_is_learning.course_id = course.id').where({ userId: request.currentUser.id, active: false }));
    })
    .select('course.id', 'course.title');
  courses.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
  response.success(courses);
};

// [claude comment] starts learning every public course in the folder; a course the learner hasn't put into a folder yet goes into a copy of the folder (same names) on the learner's page
const learnFolder = async (request, response) => {
  await mustBeAuthenticated(request.currentUser);
  const learner = request.currentUser;
  const visible = await publicFolders.visibleFolderOf(parseInt(request.body['folderId']));
  if (!visible) return notFound(response);
  const { folder } = visible;
  const { folders: nestedFolders, courses } = await publicFolders.contentsOf(folder);
  const courseIds = courses.map((dto) => dto.course.id);

  const { startedCourses, myFolderId } = await knex.transaction(async (trx) => {
    const cuils = courseIds.length ? await trx('courseUserIsLearning').where({ userId: learner.id }).whereIn('courseId', courseIds) : [];
    const newCourseIds = courseIds.filter((id) => !cuils.some((cuil) => cuil.courseId === id));
    const resumedCourseIds = cuils.filter((cuil) => !cuil.active).map((cuil) => cuil.courseId);
    if (newCourseIds.length) await trx('courseUserIsLearning').insert(newCourseIds.map((courseId) => ({ courseId, userId: learner.id, active: true })));
    if (resumedCourseIds.length) await trx('courseUserIsLearning').where({ userId: learner.id }).whereIn('courseId', resumedCourseIds).update({ active: true });

    let copyId = null;
    if (learner.id !== folder.userId && courseIds.length) {
      const placedCourseIds = (await trx('coursePlacement').where({ userId: learner.id }).whereIn('courseId', courseIds).whereNotNull('folderId').select('courseId')).map((row) => row.courseId);
      const toPlace = courses.filter((dto) => !placedCourseIds.includes(dto.course.id));
      const copyIdOf = {};
      const copyOf = async (folderId) => {
        if (!copyIdOf[folderId]) {
          const source = folderId === folder.id ? folder : nestedFolders.find((f) => f.id === folderId);
          const parentCopyId = folderId === folder.id ? null : await copyOf(source.parentId);
          copyIdOf[folderId] = await folders.findOrCreateFolder(trx, learner.id, source.name, parentCopyId);
        }
        return copyIdOf[folderId];
      };
      for (const dto of toPlace) {
        await trx('coursePlacement')
          .insert({ userId: learner.id, courseId: dto.course.id, folderId: await copyOf(dto.folderId) })
          .onConflict(['userId', 'courseId']).merge();
      }
      copyId = toPlace.length ? copyIdOf[folder.id] : null;
    }
    return { startedCourses: courses.filter((dto) => newCourseIds.includes(dto.course.id)), myFolderId: copyId };
  });

  const authorIds = [...new Set([folder.userId, ...startedCourses.map((dto) => dto.course.user_id)])].filter((id) => id !== learner.id);
  for (const authorId of authorIds) {
    const nOfCourses = authorId === folder.userId ? startedCourses.length : startedCourses.filter((dto) => dto.course.user_id === authorId).length;
    if (nOfCourses > 0) {
      await NotificationModel.create({
        type: 'someone_started_learning_your_folder',
        content: { learnerId: learner.id, learnerUsername: learner.username, learnerAvatarUrl: learner.avatarUrl, folderId: folder.id, folderOwnerId: folder.userId, folderName: folder.name, nOfCourses, ifOwnFolder: authorId === folder.userId },
        userId: authorId
      });
    }
  }

  response.success({ nOfStartedCourses: startedCourses.length, myFolderId });
};

export { placeInBooksFolder };
export default {
  getMyCourseFolders, placeCourses,
  setFolderPublic, makeCoursesPublic, getPublicFolders, getFolderCourses, learnFolder,
  createFolder: folders.createFolder, renameFolder: folders.renameFolder, deleteFolder: folders.deleteFolder, moveFolder: folders.moveFolder, nestFolder: folders.nestFolder
};
