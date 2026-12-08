import { computeDueAlert } from './activity.js';

function isVietnameseText(text = '') {
  return /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]|(tiến độ|việc|gấp|quá hạn|báo cáo|thành viên|hoạt động|hôm nay|làm gì|giảng viên)/i.test(
    text
  );
}

export async function buildProjectSnapshot(models, project) {
  const [memberships, tasks, activities] = await Promise.all([
    models.ProjectMember.findByProject(project.id),
    models.Task.findByProject(project.id),
    models.ActivityLog.findByProject(project.id, 10)
  ]);

  const userIds = [
    ...memberships.map((m) => m.userId),
    ...activities.map((a) => a.userId)
  ];
  const users = await models.User.findByIds(userIds);
  const userMap = new Map(users.map((u) => [u.id, u]));

  const taskIds = tasks.map((t) => t.id);
  const comments = taskIds.length > 0 ? await models.Comment.findByTaskIds(taskIds) : [];

  const enrichedTasks = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate || null,
    dueAlert: computeDueAlert(t.dueDate, t.status),
    assigneeName: t.assigneeId ? userMap.get(t.assigneeId)?.name || 'Unknown' : 'Unassigned'
  }));

  const overdueTasks = enrichedTasks.filter((t) => t.dueAlert === 'overdue');
  const dueSoonTasks = enrichedTasks.filter((t) => t.dueAlert === 'due_soon');
  const activeHighTasks = enrichedTasks.filter(
    (t) => t.status !== 'done' && t.priority === 'high'
  );

  const memberSummary = memberships.map((m) => {
    const uid = m.userId;
    const assigned = tasks.filter((t) => t.assigneeId === uid);
    const done = assigned.filter((t) => t.status === 'done').length;
    const overdue = assigned.filter(
      (t) => computeDueAlert(t.dueDate, t.status) === 'overdue'
    ).length;
    const commentCount = comments.filter((c) => c.userId === uid).length;
    return {
      name: userMap.get(uid)?.name || 'Member',
      role: m.role,
      assigned: assigned.length,
      done,
      overdue,
      comments: commentCount,
      completionRate: assigned.length > 0 ? Math.round((done / assigned.length) * 100) : 0
    };
  });

  const totalTasks = tasks.length;
  const todoCount = tasks.filter((t) => t.status === 'todo').length;
  const doingCount = tasks.filter((t) => t.status === 'doing').length;
  const reviewCount = tasks.filter((t) => t.status === 'review').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const completionRate = totalTasks > 0 ? Math.round((doneCount / totalTasks) * 100) : 0;

  const recentActivities = activities.slice(0, 6).map((a) => ({
    actor: userMap.get(a.userId)?.name || 'Member',
    action: a.action,
    detail: a.detail || '',
    createdAt: a.createdAt
  }));

  return {
    projectName: project.name,
    projectDescription: project.description || '',
    counts: {
      totalTasks,
      todoCount,
      doingCount,
      reviewCount,
      doneCount,
      completionRate,
      overdueCount: overdueTasks.length,
      dueSoonCount: dueSoonTasks.length,
      totalComments: comments.length
    },
    overdueTasks,
    dueSoonTasks,
    activeHighTasks,
    tasks: enrichedTasks,
    members: memberSummary,
    recentActivities
  };
}

export function generateFallbackReply(message, snapshot) {
  const vi = isVietnameseText(message);
  const q = String(message || '').toLowerCase();
  const c = snapshot.counts;

  // 1. Urgent / Overdue / What to do next
  if (/(gấp|urgent|quá hạn|overdue|deadline|hạn|làm gì|next|priorit)/i.test(q)) {
    const lines = [];
    if (vi) {
      lines.push(`Danh sách việc cần ưu tiên trong "${snapshot.projectName}":`);
      if (snapshot.overdueTasks.length > 0) {
        lines.push(`\n🔴 Quá hạn (${snapshot.overdueTasks.length}):`);
        snapshot.overdueTasks.forEach((t) =>
          lines.push(`- [${t.status.toUpperCase()}] ${t.title} — ${t.assigneeName} (Hạn: ${t.dueDate})`)
        );
      }
      if (snapshot.dueSoonTasks.length > 0) {
        lines.push(`\n🟡 Sắp tới hạn trong 48h (${snapshot.dueSoonTasks.length}):`);
        snapshot.dueSoonTasks.forEach((t) =>
          lines.push(`- [${t.status.toUpperCase()}] ${t.title} — ${t.assigneeName} (Hạn: ${t.dueDate})`)
        );
      }
      if (snapshot.overdueTasks.length === 0 && snapshot.dueSoonTasks.length === 0) {
        lines.push('\n✅ Hiện không có task nào quá hạn hoặc sắp hết hạn trong 48 giờ tới.');
        const openTasks = snapshot.tasks.filter((t) => t.status !== 'done').slice(0, 4);
        if (openTasks.length > 0) {
          lines.push('\nCác việc đang mở tiếp theo:');
          openTasks.forEach((t) =>
            lines.push(`- [${t.status.toUpperCase()} · ${t.priority}] ${t.title} (${t.assigneeName})`)
          );
        }
      }
    } else {
      lines.push(`Priority action items for "${snapshot.projectName}":`);
      if (snapshot.overdueTasks.length > 0) {
        lines.push(`\nOverdue (${snapshot.overdueTasks.length}):`);
        snapshot.overdueTasks.forEach((t) =>
          lines.push(`- [${t.status.toUpperCase()}] ${t.title} — ${t.assigneeName} (Due: ${t.dueDate})`)
        );
      }
      if (snapshot.dueSoonTasks.length > 0) {
        lines.push(`\nDue within 48 hours (${snapshot.dueSoonTasks.length}):`);
        snapshot.dueSoonTasks.forEach((t) =>
          lines.push(`- [${t.status.toUpperCase()}] ${t.title} — ${t.assigneeName} (Due: ${t.dueDate})`)
        );
      }
      if (snapshot.overdueTasks.length === 0 && snapshot.dueSoonTasks.length === 0) {
        lines.push('\nNo overdue or due-soon tasks right now. Great pace!');
      }
    }
    return lines.join('\n');
  }

  // 2. Team / Member contribution
  if (/(thành viên|member|đóng góp|contribution|ai làm|team|phân công)/i.test(q)) {
    const lines = [
      vi
        ? `Thống kê đóng góp thành viên của "${snapshot.projectName}" (${snapshot.members.length} thành viên):`
        : `Team contribution breakdown for "${snapshot.projectName}" (${snapshot.members.length} members):`
    ];
    snapshot.members.forEach((m) => {
      lines.push(
        vi
          ? `- ${m.name} (${m.role}): Hoàn thành ${m.done}/${m.assigned} task (${m.completionRate}%), quá hạn: ${m.overdue}, bình luận: ${m.comments}.`
          : `- ${m.name} (${m.role}): ${m.done}/${m.assigned} tasks done (${m.completionRate}%), overdue: ${m.overdue}, comments: ${m.comments}.`
      );
    });
    return lines.join('\n');
  }

  // 3. Recent activities
  if (/(hoạt động|activity|gần đây|recent|log|nhật ký)/i.test(q)) {
    const lines = [
      vi
        ? `Hoạt động gần nhất trong "${snapshot.projectName}":`
        : `Recent activity in "${snapshot.projectName}":`
    ];
    if (snapshot.recentActivities.length === 0) {
      lines.push(vi ? '- Chưa có nhật ký hoạt động nào.' : '- No activity recorded yet.');
    } else {
      snapshot.recentActivities.forEach((a) => {
        lines.push(`- ${a.actor}: ${a.detail || a.action}`);
      });
    }
    return lines.join('\n');
  }

  // 4. Default: Overall progress report
  if (vi) {
    const lines = [
      `📊 Báo cáo tiến độ dự án "${snapshot.projectName}":`,
      `- Hoàn thành: ${c.doneCount}/${c.totalTasks} task (${c.completionRate}%)`,
      `- Phân bổ cột: To do (${c.todoCount}) · Doing (${c.doingCount}) · Review (${c.reviewCount}) · Done (${c.doneCount})`,
      `- Cảnh báo hạn: ${c.overdueCount} quá hạn, ${c.dueSoonCount} sắp tới hạn (<48h)`,
      `- Tương tác: ${snapshot.members.length} thành viên · ${c.totalComments} bình luận`
    ];
    if (snapshot.overdueTasks.length > 0) {
      lines.push(
        `\nGợi ý ưu tiên ngay: xử lý "${snapshot.overdueTasks[0].title}" (${snapshot.overdueTasks[0].assigneeName}).`
      );
    } else if (snapshot.dueSoonTasks.length > 0) {
      lines.push(
        `\nGợi ý ưu tiên tiếp theo: hoàn tất "${snapshot.dueSoonTasks[0].title}" trước hạn ${snapshot.dueSoonTasks[0].dueDate}.`
      );
    }
    return lines.join('\n');
  }

  const lines = [
    `Progress summary for "${snapshot.projectName}":`,
    `- Completion: ${c.doneCount}/${c.totalTasks} tasks done (${c.completionRate}%)`,
    `- Columns: To do (${c.todoCount}) · Doing (${c.doingCount}) · Review (${c.reviewCount}) · Done (${c.doneCount})`,
    `- Deadlines: ${c.overdueCount} overdue, ${c.dueSoonCount} due within 48h`,
    `- Team: ${snapshot.members.length} members · ${c.totalComments} comments`
  ];
  if (snapshot.overdueTasks.length > 0) {
    lines.push(
      `\nRecommended next step: resolve overdue task "${snapshot.overdueTasks[0].title}" (${snapshot.overdueTasks[0].assigneeName}).`
    );
  }
  return lines.join('\n');
}

export async function askProjectAssistant({
  models,
  project,
  message,
  history = [],
  apiKey = process.env.GEMINI_API_KEY || '',
  model = process.env.GEMINI_MODEL || 'gemini-2.5-flash'
}) {
  const snapshot = await buildProjectSnapshot(models, project);
  const cleanKey = String(apiKey || '').trim();
  const hasRealKey =
    Boolean(cleanKey) && cleanKey !== 'replace_with_your_gemini_api_key';

  if (hasRealKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const systemText = [
        'You are TeamBoard Assistant, a concise, helpful project management assistant.',
        'Always answer strictly based on the live project snapshot JSON provided below. Never invent tasks, dates, or members that are not in the JSON.',
        'Reply in the same language as the user (Vietnamese if they write in Vietnamese, English if they write in English).',
        'Use clean bullet points and keep answers practical and under 220 words.',
        `LIVE_PROJECT_SNAPSHOT:\n${JSON.stringify(snapshot)}`
      ].join('\n');

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .filter((m) => m && typeof m.text === 'string' && m.text.trim())
            .map((m) => ({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.text.trim().slice(0, 800) }]
            }))
        : [];

      const contents = [
        ...safeHistory,
        { role: 'user', parts: [{ text: message }] }
      ];

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(cleanKey)}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemText }] },
          contents,
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 512
          }
        }),
        signal: controller.signal
      });

      if (res.ok) {
        const data = await res.json();
        const aiText =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim() || '';
        if (aiText) {
          return {
            reply: aiText,
            mode: 'gemini',
            model,
            generatedAt: new Date().toISOString()
          };
        }
      }
    } catch (_err) {
      // Silently fall back to smart deterministic analyzer so the user always gets an accurate answer
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    reply: generateFallbackReply(message, snapshot),
    mode: 'smart-fallback',
    model: null,
    generatedAt: new Date().toISOString()
  };
}
