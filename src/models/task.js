import { DataTypes } from 'sequelize';

export function defineTask(sequelize) {
  return sequelize.define(
    'Task',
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
      title: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      status: {
        type: DataTypes.ENUM('todo', 'doing', 'review', 'done'),
        allowNull: false,
        defaultValue: 'todo'
      },
      priority: {
        type: DataTypes.ENUM('low', 'medium', 'high'),
        allowNull: false,
        defaultValue: 'medium'
      },
      dueDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'due_date'
      },
      assigneeId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        field: 'assignee_id'
      },
      createdBy: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'created_by'
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'created_at'
      },
      updatedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'updated_at'
      }
    },
    {
      tableName: 'tasks',
      timestamps: true,
      underscored: true,
      indexes: [
        { fields: ['project_id', 'status'] },
        { fields: ['project_id', 'assignee_id'] }
      ]
    }
  );
}
