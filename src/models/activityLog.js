import { DataTypes } from 'sequelize';

export function defineActivityLog(sequelize) {
  return sequelize.define(
    'ActivityLog',
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      projectId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'project_id'
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'user_id'
      },
      taskId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        field: 'task_id'
      },
      action: {
        type: DataTypes.STRING(60),
        allowNull: false
      },
      detail: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at'
      }
    },
    {
      tableName: 'activity_logs',
      timestamps: false,
      underscored: true,
      indexes: [{ fields: ['project_id', 'created_at'] }]
    }
  );
}
